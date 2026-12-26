'use strict';
// Production delivery only. Configuration stays on the server.
const { randomUUID } = require('node:crypto');

const MAX_BODY = 16 * 1024;
const LIMITS = { name: 80, email: 254, phone: 30, type: 60, town: 60, size: 60, when: 60, message: 1500 };
const MIN_MESSAGE = 3;
const OPTIONAL = ['type', 'town', 'size', 'when'];
// The hidden field a person never sees. A filled one is refused out loud, never dropped quietly.
const TRAP_FIELD = 'cheely_ref';

// One address, ASCII only, with a dot in the domain. No spaces, brackets, quotes or line breaks
// can pass, so an address can never add a header or a second recipient.
const EMAIL = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g;
// Characters nobody sees (soft hyphen, zero-width and direction marks, and the blank filler
// letters people paste to make an empty-looking name). They come out of every one-line
// field, so a name cannot be made of nothing or read backwards. In the message only the
// marks that reverse or fence off text come out.
const INVISIBLE = /[\u00ad\u061c\u115f\u1160\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2069\u3164\ufeff\uffa0]/g;
const BIDI = /[\u202a-\u202e\u2066-\u2069]/g;

/* ---------- settings ---------- */

function readConfig(env) {
  const token=(env.CHEELY_RELAY_TOKEN||'').trim();
  const on=env.INQUIRY_DELIVERY?.trim()==='on';
  const problems=token.length>=40 ? [] : ['CHEELY_RELAY_TOKEN'];
  return {on, enabled:on&&!problems.length,problems,cfg:{token,origins:[]}};
}

async function relay({token,values}) {
  const response=await fetch('https://vloom.studio/api/cheely-estimate',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
    body:JSON.stringify({...values,at:Date.now(),id:randomUUID()})
  });
  if(!response.ok)throw new Error('Relay status '+response.status);
  const result=await response.json();
  if(result?.sent!==true || result.ok!==true)throw new Error('Unconfirmed');
  return result;
}

/* ---------- the request ---------- */

const header = (req, name) => {
  const v = req.headers ? req.headers[name] : undefined;
  return typeof v === 'string' ? v.trim() : Array.isArray(v) ? String(v[0] || '').trim() : '';
};

// Browsers say where a POST comes from. Only this site's own page may post here. Every
// current browser sends Origin with a POST, and Sec-Fetch-Site as well. A request with
// neither did not come from a page in a browser, so it is refused too.
function sameOrigin(req, cfg) {
  const origin = header(req, 'origin').replace(/\/+$/, '');
  if (origin) {
    const host = header(req, 'host');
    const allowed = new Set(cfg.origins);
    if (host) {
      allowed.add('https://' + host);
      if (/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) allowed.add('http://' + host);
    }
    return allowed.has(origin);
  }
  return header(req, 'sec-fetch-site') === 'same-origin';
}

const clientKey = (req) => header(req, 'x-real-ip') || header(req, 'x-forwarded-for').split(',')[0].trim() || (req.socket && req.socket.remoteAddress) || 'unknown';

function httpError(status, code) {
  const e = new Error(code);
  e.status = status;
  e.code = code;
  return e;
}

// Vercel hands over a body it has already read (req.body); plain Node hands over a stream.
function readJson(req) {
  return new Promise((resolve, reject) => {
    if (Number(header(req, 'content-length') || 0) > MAX_BODY) return reject(httpError(413, 'too_large'));
    const parse = (text) => {
      try {
        return resolve(JSON.parse(text));
      } catch (err) {
        return reject(httpError(400, 'bad_json'));
      }
    };
    let ready;
    try {
      ready = req.body; // on Vercel this getter throws when the JSON is malformed
    } catch (err) {
      return reject(httpError(400, 'bad_json'));
    }
    if (ready !== undefined && ready !== null) {
      if (Buffer.isBuffer(ready)) ready = ready.toString('utf8');
      if (typeof ready !== 'string') {
        // already parsed by the platform: hold it to the same size limit
        let size = MAX_BODY + 1;
        try {
          size = Buffer.byteLength(JSON.stringify(ready) || '', 'utf8');
        } catch (err) {}
        return size > MAX_BODY ? reject(httpError(413, 'too_large')) : resolve(ready);
      }
      if (Buffer.byteLength(ready, 'utf8') > MAX_BODY) return reject(httpError(413, 'too_large'));
      return parse(ready);
    }
    // nothing was handed over and the stream has already been read to its end: there is no body
    if (req.readableEnded) return reject(httpError(400, 'bad_json'));
    const chunks = [];
    let size = 0;
    let over = false;
    const timer = setTimeout(() => reject(httpError(400, 'bad_request')), 5000);
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) over = true;
      else chunks.push(chunk);
    });
    req.on('end', () => {
      clearTimeout(timer);
      if (over) return reject(httpError(413, 'too_large'));
      return parse(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', () => {
      clearTimeout(timer);
      reject(httpError(400, 'bad_request'));
    });
  });
}

/* ---------- the fields, checked again on the server ---------- */

const oneLine = (s) => s.replace(/[\t\r\n]+/g, ' ').replace(CONTROL, '').replace(INVISIBLE, '').replace(/\s+/g, ' ').trim();
const block = (s) =>
  s
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, ' ')
    .split('\n')
    // a run of spaces inside a line is closed up: with a long enough run, a mail program
    // that wraps lines would show the words after it on a row of their own, with no mark
    .map((line) => line.replace(CONTROL, '').replace(BIDI, '').replace(/\s+$/, '').replace(/\s{2,}/g, ' '))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

function validate(body) {
  const src = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const text = (key) => (typeof src[key] === 'string' ? src[key] : '');
  if (text(TRAP_FIELD).trim()) return { ok: false, trap: true, fields: {} };
  const fields = {};

  const name = oneLine(text('name'));
  // a name has at least one letter or digit: dots, dashes or symbols alone are not one
  if (!name || !/[\p{L}\p{N}]/u.test(name)) fields.name = 'required';
  else if (name.length < 2) fields.name = 'too_short';
  else if (name.length > LIMITS.name) fields.name = 'too_long';

  const phone = oneLine(text('phone'));
  if (phone) {
    const digits = phone.replace(/\D/g, '').length;
    if (phone.length > LIMITS.phone || digits < 7 || digits > 15 || /[^0-9+().\-\s#extEXT]/.test(phone)) fields.phone = 'invalid';
  }

  const email = text('email').trim();
  if (email && (email.length > LIMITS.email || !EMAIL.test(email))) fields.email = 'invalid';

  // a request that comes through the website needs one way to reply to it
  if (!phone || !email) fields.contact = 'required';

  const more = {};
  for (const key of OPTIONAL) {
    more[key] = oneLine(text(key));
    if (more[key].length > LIMITS[key]) fields[key] = 'too_long';
  }

  const message = block(text('message'));
  if (!message) fields.message = 'required';
  else if (message.length < MIN_MESSAGE) fields.message = 'too_short';
  else if (message.length > LIMITS.message) fields.message = 'too_long';

  if (Object.keys(fields).length) return { ok: false, trap: false, fields };
  return { ok: true, trap: false, fields, values: { name, phone, email, ...more, message } };
}

/* ---------- a small limit per visitor, and overall ---------- */

// Kept in memory, so it holds only for as long as one copy of this function stays warm. It
// slows a flood; it is not a wall. The wall is the rate limit rule in the Vercel Firewall,
// which turns a request away before it reaches this function and counts across every copy
// of it (README.md, "The limit on requests"). Here: 5 per visitor in 10 minutes, and for
// everyone together 20 an hour and 60 a day. A contractor's form sees a few requests a
// day, so only a flood meets these, and the mailbox that sends them is shared with other
// websites and has a daily limit of its own.
function createLimiter({ perVisitor = 5, windowMs = 10 * 60 * 1000, overall = 20, overallWindowMs = 60 * 60 * 1000, perDay = 60, dayMs = 24 * 60 * 60 * 1000 } = {}) {
  const seen = new Map();
  let all = [];
  let day = [];
  return {
    // 'ok', or which limit turned the request away: 'site' (everyone together) or
    // 'visitor' (this one address). A request that is turned away is not counted.
    ask(key, t) {
      all = all.filter((x) => t - x < overallWindowMs);
      day = day.filter((x) => t - x < dayMs);
      // This address's own limit is asked first, so an address that asks too often is told
      // so (429) even while the limit for everyone together is full as well.
      const mine = (seen.get(key) || []).filter((x) => t - x < windowMs);
      if (mine.length >= perVisitor) {
        seen.set(key, mine);
        return 'visitor';
      }
      if (all.length >= overall || day.length >= perDay) return 'site';
      mine.push(t);
      seen.set(key, mine);
      all.push(t);
      day.push(t);
      if (seen.size > 500) {
        for (const [k, list] of seen) if (!list.some((x) => t - x < windowMs)) seen.delete(k);
      }
      return 'ok';
    },
    allow(key, t) {
      return this.ask(key, t) === 'ok';
    },
  };
}

/* ---------- the handler ---------- */

function createHandler(options = {}) {
  const env = options.env || process.env;
  const send = options.send || relay;
  const now = options.now || (() => new Date());
  const log = options.log || ((line) => console.error(line));
  const limiter = createLimiter(options.limits);
  let warned = false;

  return async function handler(req, res) {
    const method = String(req.method || 'GET').toUpperCase();
    const reply = (status, body, extra) => {
      res.statusCode = status;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (extra) for (const key of Object.keys(extra)) res.setHeader(key, extra[key]);
      res.end(method === 'HEAD' ? undefined : JSON.stringify(body));
    };
    try {
      const state = readConfig(env);
      if (header(req,'host').toLowerCase() !== 'www.cheelyslawnandlandscape.com' || env.VERCEL_ENV !== 'production') state.enabled=false;
      if (method === 'GET' || method === 'HEAD') return reply(200, { ok: true, delivery: state.enabled ? 'on' : 'off' });
      if (method !== 'POST') return reply(405, { ok: false, error: 'method_not_allowed' }, { Allow: 'GET, HEAD, POST' });

      // Off: answer before reading a single byte of what the visitor typed.
      if (!state.enabled) {
        if (state.on && !warned) {
          warned = true;
          log('inquiry: INQUIRY_DELIVERY is on, but these settings are missing or not valid: ' + state.problems.join(', '));
        }
        return reply(503, { ok: false, error: 'delivery_not_enabled' });
      }

      if (!sameOrigin(req, state.cfg)) return reply(403, { ok: false, error: 'forbidden' });
      if (!/^application\/json\b/i.test(header(req, 'content-type'))) return reply(415, { ok: false, error: 'unsupported_media_type' });

      let body;
      try {
        body = await readJson(req);
      } catch (err) {
        return reply(err.status || 400, { ok: false, error: err.code || 'bad_request' });
      }
      const checked = validate(body);
      if (checked.trap) return reply(400, { ok: false, error: 'rejected' });
      if (!checked.ok) return reply(422, { ok: false, error: 'invalid', fields: checked.fields });

      const when = now();
      // Two different answers. One address asking too often gets 429, the same answer the
      // firewall rule gives. The limit for everyone together is not this visitor's doing:
      // the website is taking no more for now, which is 503.
      const turn = limiter.ask(clientKey(req), when.getTime());
      if (turn === 'visitor') return reply(429, { ok: false, error: 'rate_limited' }, { 'Retry-After': '600' });
      if (turn !== 'ok') return reply(503, { ok: false, error: 'busy' }, { 'Retry-After': '3600' });

      try {
        const result = await send({token:state.cfg.token,values:checked.values});
        const testCopy=typeof result?.copied==='boolean' ? {copied:result.copied} : {};
        return reply(200, {ok:true,sent:true,...testCopy});
      } catch (error) {
        const code=/^Relay status [0-9]{3}$/.test(error?.message)?error.message:'unconfirmed';
        log('inquiry: '+code);
        return reply(502,{ok:false,error:'delivery_unconfirmed'});
      }
    } catch (err) {
      // the kind of error only (TypeError, RangeError...), never its text
      log('inquiry: unexpected ' + (err && typeof err.name === 'string' && /^[A-Za-z]{1,30}$/.test(err.name) ? err.name : 'error'));
      try {
        return reply(500, { ok: false, error: 'server_error' });
      } catch (err2) {
        return undefined;
      }
    }
  };
}

module.exports = createHandler();
module.exports.createHandler = createHandler;
module.exports.readConfig = readConfig;
module.exports.validate = validate;

module.exports.createLimiter = createLimiter;
module.exports.sameOrigin = sameOrigin;
module.exports.LIMITS = LIMITS;
module.exports.MIN_MESSAGE = MIN_MESSAGE;
module.exports.TRAP_FIELD = TRAP_FIELD;
