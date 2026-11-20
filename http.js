export class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export async function readJson(request, limit) {
  if (request.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
    throw new RequestError(415, 'Expected application/json.');
  }
  if (['cross-site', 'same-site'].includes(request.headers['sec-fetch-site'])) {
    throw new RequestError(403, 'Use the scanner page to make this request.');
  }
  const body = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) throw new RequestError(413, 'Request is too large.');
    body.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(body).toString('utf8'));
  } catch {
    throw new RequestError(400, 'Invalid JSON.');
  }
}
