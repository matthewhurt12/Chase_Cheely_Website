'use strict';
// Production delivery only. Configuration stays on the server.
const tls = require('node:tls');
const { randomBytes } = require('node:crypto');

const MAX_BODY = 16 * 1024;
const LIMITS = { name: 80, email: 254, phone: 30, type: 60, town: 60, size: 60, when: 60, message: 1500 };
const MIN_MESSAGE = 3;
const OPTIONAL = ['type', 'town', 'size', 'when'];
// The hidden field a person never sees. A filled one is refused out loud, never dropped quietly.
const TRAP_FIELD = 'cheely_ref';

// One address, ASCII only, with a dot in the domain. No spaces, brackets, quotes or line breaks
// can pass, so an address can never add a header or a second recipient.
const EMAIL = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
const HOSTNAME = /^(?=.{1,253}$)[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g;
// Characters nobody sees (soft hyphen, zero-width and direction marks, and the blank filler
// letters people paste to make an empty-looking name). They come out of every one-line
// field, so a name cannot be made of nothing or read backwards. In the message only the
// marks that reverse or fence off text come out.
const INVISIBLE = /[\u00ad\u061c\u115f\u1160\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2069\u3164\ufeff\uffa0]/g;
const BIDI = /[\u202a-\u202e\u2066-\u2069]/g;

/* ---------- settings ---------- */

// The mailbox that sends for this site, and Google's mail server for it. Neither is a
// secret: the address is on every message it sends. Its password is a setting, and only a
// setting. So is the address requests go to.
const SENDER = 'inquiries@vloom.studio';
const MAIL_HOST = 'smtp.gmail.com';
// Google shows an app password as four groups of four letters. The spaces are for reading:
// pasted with them or without, it is the same sixteen letters.
const APP_PASSWORD_SPACED = /^(?:[A-Za-z]{4} ){3}[A-Za-z]{4}$/;

function readConfig(env) {
  const get = (key) => (typeof env[key] === 'string' ? env[key].trim() : '');
  const from = get('INQUIRY_FROM') || SENDER;
  // the password under either name (see the list at the top); SMTP_PASS wins
  const pass = get('SMTP_PASS') || get('SMTP_APP_PASSWORD');
  const cfg = {
    to: get('INQUIRY_TO'),
    from,
    host: get('SMTP_HOST') || MAIL_HOST,
    port: Number(get('SMTP_PORT') || 465),
    user: get('SMTP_USER') || from,
    pass: APP_PASSWORD_SPACED.test(pass) ? pass.replace(/ /g, '') : pass,
    origins: get('INQUIRY_ALLOWED_ORIGINS')
      .split(',')
      .map((s) => s.trim().replace(/\/+$/, ''))
      .filter(Boolean),
  };
  // names only: a value never goes into this list, so it can be logged
  const problems = [];
  if (!EMAIL.test(cfg.to) || cfg.to.length > 254) problems.push('INQUIRY_TO');
  if (!EMAIL.test(cfg.from) || cfg.from.length > 254) problems.push('INQUIRY_FROM');
  if (!HOSTNAME.test(cfg.host)) problems.push('SMTP_HOST');
  if (!Number.isInteger(cfg.port) || cfg.port < 1 || cfg.port > 65535) problems.push('SMTP_PORT');
  if (!cfg.user || /[\r\n\0]/.test(cfg.user)) problems.push('SMTP_USER');
  if (!cfg.pass || /[\r\n\0]/.test(cfg.pass)) problems.push('SMTP_PASS');
  const on = get('INQUIRY_DELIVERY').toLowerCase() === 'on';
  return { on, enabled: on && problems.length === 0, problems, cfg };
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
    const host = header(req, 'x-forwarded-host') || header(req, 'host');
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
  if (!phone && !email) fields.contact = 'required';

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

/* ---------- the email ---------- */

// A header word that is not plain ASCII is sent as RFC 2047 "encoded words", each one whole
// characters and at most 75 long. So is plain text that already looks like an encoded word
// ("=?"): a mail program must never decode something a visitor typed as if this file had
// written it.
function encodeWords(text) {
  if (/^[\x20-\x7e]*$/.test(text) && text.indexOf('=?') === -1) return text;
  const words = [];
  let chunk = '';
  let bytes = 0;
  for (const ch of text) {
    const size = Buffer.byteLength(ch, 'utf8');
    if (bytes + size > 45) {
      words.push(chunk);
      chunk = '';
      bytes = 0;
    }
    chunk += ch;
    bytes += size;
  }
  if (chunk) words.push(chunk);
  return words.map((w) => '=?UTF-8?B?' + Buffer.from(w, 'utf8').toString('base64') + '?=').join('\r\n ');
}

function buildMessage({ cfg, values, when, site }) {
  const stamp = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(when);
  const row = (label, value) => (label + ':').padEnd(8) + (value || 'not given');
  // What the visitor wrote is marked, every line behind "| ", so a line typed into the form
  // cannot pass for a line of this message's own (a second "Sent from" line, a notice, a
  // bill). A long line still wraps in a mail program, and only its first row has the mark.
  // Not ">": that is the mark of a quoted reply, which some mail programs fold away or show
  // as old text, and these lines are the part the owner most needs to read.
  const quoted = values.message.split('\n').map((line) => (line ? '| ' + line : '|'));
  const body = [
    'New estimate request from the Cheelys Lawn and Landscape website',
    // How to answer comes first, where it is read before Reply is pressed. The visitor's name
    // is not repeated in this line: it is the website's own sentence, and a name is free text.
    values.email ? 'Reply to this email to answer them directly.' : 'No email address was given, so do not reply to this email. Call or text ' + values.phone + '.',
    '',
    row('Name', values.name),
    row('Phone', values.phone),
    row('Email', values.email),
    '',
    row('Job', values.type),
    row('Town', values.town),
    row('Size', values.size),
    row('When', values.when),
    '',
    'What they wrote:',
    ...quoted,
    '',
    '--',
    'Sent from the estimate form' + (site ? ' on ' + site : '') + ', ' + stamp + ' Eastern.',
    'A visitor typed everything above into the website. None of it has been checked.',
    'Take care with any link in it, and with anything that asks for money.',
    '',
  ].join('\r\n');
  const encoded = Buffer.from(body, 'utf8').toString('base64').replace(/.{76}/g, '$&\r\n');
  const domain = cfg.from.split('@')[1];
  return [
    'Date: ' + when.toUTCString().replace(/GMT$/, '+0000'),
    'From: "Cheelys Lawn and Landscape website" <' + cfg.from + '>',
    'To: <' + cfg.to + '>',
    // A reply goes to the visitor when they gave an address. When they gave only a phone
    // number it goes to the owner's own inbox: a reply sent by mistake then comes straight
    // back to him and never sits unread in the sending mailbox.
    'Reply-To: <' + (values.email || cfg.to) + '>',
    'Subject: ' + encodeWords('Website estimate request from ' + values.name),
    'Message-ID: <' + randomBytes(12).toString('hex') + '.' + when.getTime() + '@' + domain + '>',
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    'Auto-Submitted: auto-generated',
    '',
    encoded.replace(/\r\n$/, ''),
  ].join('\r\n');
}

/* ---------- sending: a small SMTP client over TLS ---------- */

// Errors from here carry a stage name, a kind and the mail server's status code, and nothing
// else: never the server's text, an address or a password. These are the only words a log
// line about a failed delivery can contain.
const STAGES = ['connect', 'greeting', 'hello', 'login', 'sender', 'recipient', 'data', 'accepted'];
const KINDS = ['refused', 'timeout', 'connection', 'closed', 'protocol', 'no_login_method', 'bad_address'];
function sendSmtp(options) {
  const { host, port, user, pass, from, to, data } = options;
  const timeoutMs = options.timeoutMs || 9000;
  const connect = options.connect || ((o) => tls.connect({ host: o.host, port: o.port, servername: o.host, minVersion: 'TLSv1.2' }));

  return new Promise((resolve, reject) => {
    let settled = false;
    let stage = 'connect';
    const stop = (kind, code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        socket.destroy();
      } catch (err) {}
      const e = new Error('mail ' + kind + ' at ' + stage);
      e.kind = kind;
      e.stage = stage;
      e.smtp = code || 0;
      reject(e);
    };
    if (!EMAIL.test(from) || !EMAIL.test(to)) {
      const e = new Error('mail bad_address at connect');
      e.kind = 'bad_address';
      e.stage = 'connect';
      e.smtp = 0;
      return reject(e);
    }
    let socket;
    let timer = null;
    try {
      socket = connect({ host, port });
    } catch (err) {
      socket = { destroy() {} };
      return stop('connection');
    }
    timer = setTimeout(() => stop('timeout'), timeoutMs);

    // replies arrive as lines "250-text" (more to come) or "250 text" (last line)
    let buffer = '';
    let lines = [];
    const replies = [];
    let waiting = null;
    socket.setEncoding('utf8');
    socket.on('error', () => stop('connection'));
    socket.on('close', () => stop('closed'));
    socket.on('data', (chunk) => {
      buffer += chunk;
      if (buffer.length > 65536) return stop('protocol');
      let at;
      while ((at = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, at).replace(/\r$/, '');
        buffer = buffer.slice(at + 1);
        const m = /^(\d{3})([ -])?(.*)$/.exec(line);
        if (!m) return stop('protocol');
        lines.push(m[3]);
        if (m[2] !== '-') {
          const reply = { code: Number(m[1]), lines };
          lines = [];
          if (waiting) {
            const give = waiting;
            waiting = null;
            give(reply);
          } else {
            replies.push(reply);
          }
        }
      }
      return undefined;
    });
    const next = () =>
      new Promise((give) => {
        if (replies.length) give(replies.shift());
        else waiting = give;
      });
    const expect = async (name, codes) => {
      stage = name;
      const reply = await next();
      if (!codes.includes(reply.code)) {
        stop('refused', reply.code);
        throw new Error('stopped');
      }
      return reply;
    };
    const say = (line) => socket.write(line + '\r\n');

    (async () => {
      await expect('greeting', [220]);
      say('EHLO ' + from.split('@')[1]);
      const hello = await expect('hello', [250]);
      const offered = (hello.lines.find((l) => /^AUTH[ =]/i.test(l)) || '').toUpperCase().split(/[ =]+/);
      if (offered.includes('PLAIN')) {
        say('AUTH PLAIN ' + Buffer.from('\0' + user + '\0' + pass, 'utf8').toString('base64'));
        await expect('login', [235]);
      } else if (offered.includes('LOGIN')) {
        say('AUTH LOGIN');
        await expect('login', [334]);
        say(Buffer.from(user, 'utf8').toString('base64'));
        await expect('login', [334]);
        say(Buffer.from(pass, 'utf8').toString('base64'));
        await expect('login', [235]);
      } else {
        stage = 'login';
        stop('no_login_method');
        return;
      }
      say('MAIL FROM:<' + from + '>');
      await expect('sender', [250]);
      say('RCPT TO:<' + to + '>');
      await expect('recipient', [250, 251]);
      say('DATA');
      await expect('data', [354]);
      // a line that starts with a dot gets a second one, so a lone dot can only be ours
      socket.write(data.replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..').replace(/(?:\r\n)+$/, '') + '\r\n.\r\n');
      await expect('accepted', [250]);
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        socket.end('QUIT\r\n');
      } catch (err) {}
      resolve({ accepted: true });
    })().catch(() => {});
  });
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
  const send = options.send || sendSmtp;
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

      const site = (header(req, 'x-forwarded-host') || header(req, 'host')).replace(/[^A-Za-z0-9.:-]/g, '').slice(0, 100);
      const data = buildMessage({ cfg: state.cfg, values: checked.values, when, site });
      try {
        await send({ host: state.cfg.host, port: state.cfg.port, user: state.cfg.user, pass: state.cfg.pass, from: state.cfg.from, to: state.cfg.to, data });
      } catch (err) {
        // One of the stage names and failure kinds listed above, and a status code. Anything
        // else an error carries is left out, so no name, address, message or password can
        // reach a log through it.
        const stage = err && STAGES.includes(err.stage) ? err.stage : 'unknown';
        const kind = err && KINDS.includes(err.kind) ? err.kind : 'error';
        const code = err && Number.isInteger(err.smtp) && err.smtp >= 100 && err.smtp <= 599 ? err.smtp : 0;
        // Handed over whole, and then no word back (a timeout or a dropped connection while
        // waiting for the mail server's answer): it may have gone, it may not, and the page
        // must not call that "not sent". A refusal at that stage is a failure like any other.
        const unsure = stage === 'accepted' && kind !== 'refused';
        log('inquiry: delivery ' + (unsure ? 'not confirmed' : 'failed') + ' (' + kind + ' at ' + stage + ', mail server code ' + code + ')');
        return reply(502, { ok: false, error: unsure ? 'delivery_unconfirmed' : 'delivery_failed' });
      }
      // "sent" is said here and nowhere else: the page shows "Request sent" for this answer only
      return reply(200, { ok: true, sent: true });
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
module.exports.buildMessage = buildMessage;
module.exports.sendSmtp = sendSmtp;
module.exports.createLimiter = createLimiter;
module.exports.sameOrigin = sameOrigin;
module.exports.LIMITS = LIMITS;
module.exports.MIN_MESSAGE = MIN_MESSAGE;
module.exports.TRAP_FIELD = TRAP_FIELD;
