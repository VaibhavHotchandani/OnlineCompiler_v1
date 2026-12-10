const env = require('../config/env');
const config = env.judge;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const b64 = text => Buffer.from(text, 'utf8').toString('base64');
const decode = text => typeof text === 'string' ? Buffer.from(text, 'base64').toString('utf8').slice(0, 100000) : '';

class ProviderError extends Error {
  constructor(message, {retryable = false, acceptanceUnknown = false, retryAfterMs = 0} = {}) {
    super(message);
    this.name = 'ProviderError';
    this.retryable = retryable;
    this.acceptanceUnknown = acceptanceUnknown;
    this.retryAfterMs = retryAfterMs;
  }
}

function submissionConfigError() {
  if (!config.url) return 'Compiler URL is not configured.';
  if (config.onlineCompiler && !config.authToken) return 'OnlineCompiler API credentials are missing.';
  return null;
}

function headers(method, publicRequest) {
  const result = {Accept: 'application/json'};
  if (method === 'POST') result['Content-Type'] = 'application/json';
  if (config.onlineCompiler && publicRequest) return result;
  if (config.authToken) result['X-Auth-Token'] = config.authToken;
  if (!config.onlineCompiler) {
    if (config.rapidKey) result['X-RapidAPI-Key'] = config.rapidKey;
    if (config.rapidHost) result['X-RapidAPI-Host'] = config.rapidHost;
    if (config.authUser) result['X-Auth-User'] = config.authUser;
  }
  return result;
}

function retryAfterMs(value) {
  if (!value) return 0;
  if (/^\d+$/.test(value)) return Number(value) * 1000;
  return Math.max(0, Date.parse(value) - Date.now()) || 0;
}

function rejected(response, method) {
  const {status} = response;
  if (status === 429) {
    return new ProviderError('Compiler provider rate limit reached. Try again later.', {
      retryable: method === 'GET', retryAfterMs: retryAfterMs(response.headers.get('retry-after'))
    });
  }
  if (status >= 500 || status === 408) {
    return new ProviderError('Compiler provider is temporarily unavailable.', {retryable: true, acceptanceUnknown: method === 'POST'});
  }
  if (status === 401 || status === 403) return new ProviderError('Compiler provider authentication failed.');
  if (status === 422 && method === 'POST') return new ProviderError('Compiler rejected the configured language or execution settings (HTTP 422).');
  return new ProviderError(`Compiler rejected the request (HTTP ${status}).`);
}

async function request(path, operation, {method = 'GET', body, timeout = config.httpTimeout, publicRequest = false} = {}) {
  if (!config.url) throw new ProviderError('Compiler URL is not configured.');
  const start = Date.now();
  const transient = {retryable: true, acceptanceUnknown: method === 'POST'};
  let response;
  try {
    response = await fetch(config.url + path, {
      method, body, headers: headers(method, publicRequest), signal: AbortSignal.timeout(timeout), redirect: 'error'
    });
  } catch (error) {
    if (!env.production) console.warn('Compiler network failure', {operation, durationMs: Date.now() - start, code: error.cause?.code || error.name});
    throw new ProviderError('Compiler network request failed or timed out.', transient);
  }

  try {
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw rejected(response, method);
    }
    // Bound the upstream response, including chunked responses.
    const reader = response.body.getReader();
    const parts = [];
    let size = 0;
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 2 * 1024 * 1024) {
        await reader.cancel();
        throw new ProviderError('Compiler response exceeded the allowed size.', transient);
      }
      parts.push(Buffer.from(value));
    }
    return JSON.parse(Buffer.concat(parts).toString('utf8'));
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    throw new ProviderError('Compiler returned an unreadable response.', transient);
  } finally {
    if (!env.production) console.info('Compiler response', {operation, status: response.status, durationMs: Date.now() - start});
  }
}

async function getLanguages() {
  const items = await request('/languages', 'languages', {publicRequest: true});
  if (!Array.isArray(items) || !items.length || items.some(item =>
    !Number.isSafeInteger(item?.id) || item.id <= 0 || typeof item.name !== 'string' || !item.name.trim()
  ) || new Set(items.map(item => item.id)).size !== items.length) {
    throw new ProviderError('Compiler returned an invalid language list.');
  }
  return items;
}

async function submitCode(data) {
  const configError = submissionConfigError();
  if (configError) throw new ProviderError(configError);
  if (!Object.hasOwn(config.languageIds, data.language)) throw new ProviderError('Unsupported language.');
  const payload = {
    language_id: config.languageIds[data.language], source_code: b64(data.source_code), stdin: b64(data.stdin),
    cpu_time_limit: config.cpu, wall_time_limit: config.wall, memory_limit: config.memory, max_file_size: config.file
  };
  const result = await request('/submissions?base64_encoded=true&wait=false', 'submit', {method: 'POST', body: JSON.stringify(payload)});
  if (typeof result?.token !== 'string' || !result.token.trim() || result.token.length > 128) {
    throw new ProviderError('Compiler did not return a valid submission token.', {acceptanceUnknown: true});
  }
  return result.token;
}

function normalize(result) {
  const statusId = Number(result?.status?.id);
  if (!Number.isInteger(statusId) || statusId < 3) throw new ProviderError('Compiler returned an unexpected result status.');
  const message = decode(result.message);
  const stderr = decode(result.stderr);
  const compileOutput = decode(result.compile_output);
  let verdict = String(result.status.description || 'Execution finished').slice(0, 100);
  if (statusId === 12 && Number(result.exit_signal) === 9) {
    verdict = /memory limit|out of memory/i.test(message) ? 'Memory Limit Exceeded' : 'Runtime Error (SIGKILL, possible memory limit)';
  }
  const time = result.time == null ? null : Number(result.time);
  const memory = result.memory == null ? null : Number(result.memory);
  return {
    status: statusId === 3 ? 'success' : 'error', verdict, stdout: decode(result.stdout),
    stderr: [stderr, statusId !== 3 && message !== stderr ? message : ''].filter(Boolean).join('\n'),
    compile_output: compileOutput,
    time: Number.isFinite(time) && time >= 0 && time < 1000000 ? time : null,
    memory: Number.isInteger(memory) && memory >= 0 && memory <= 4294967295 ? memory : null
  };
}

async function getResult(token) {
  const deadline = Date.now() + config.pollTimeout;
  const path = `/submissions/${encodeURIComponent(token)}?base64_encoded=true&fields=stdout,stderr,compile_output,message,status,time,memory,exit_signal`;
  let failures = 0;
  let lastError;
  while (Date.now() < deadline) {
    let delay = config.pollInterval;
    try {
      const result = await request(path, 'poll', {timeout: Math.max(1, Math.min(config.httpTimeout, deadline - Date.now()))});
      const statusId = Number(result?.status?.id);
      if (statusId !== 1 && statusId !== 2) return normalize(result);
      failures = 0;
      lastError = undefined;
    } catch (error) {
      if (!error.retryable) throw error;
      lastError = error;
      const remaining = deadline - Date.now();
      if (error.retryAfterMs && error.retryAfterMs >= remaining) {
        throw new ProviderError('Compiler provider rate limit reached while retrieving the result.');
      }
      delay = Math.max(delay, error.retryAfterMs, 1000 * 2 ** Math.min(++failures, 3));
    }
    await pause(Math.max(0, Math.min(delay, deadline - Date.now())));
  }
  if (lastError) throw lastError;
  throw new ProviderError('Execution status retrieval timed out. The provider may still be processing.', {retryable: true});
}

module.exports = {getLanguages, submitCode, getResult, normalize, submissionConfigError, ProviderError};
