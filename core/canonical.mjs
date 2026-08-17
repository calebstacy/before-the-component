function normalize(value) {
  if (value === undefined) return null;
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(normalize);
  const result = {};
  for (const key of Object.keys(value).sort()) result[key] = normalize(value[key]);
  return result;
}

export function canonicalJson(value) {
  return JSON.stringify(normalize(value));
}

function rightRotate(value, amount) {
  return (value >>> amount) | (value << (32 - amount));
}

export function sha256Hex(message) {
  const utf8 = unescape(encodeURIComponent(String(message)));
  const words = [];
  const bitLength = utf8.length * 8;
  for (let index = 0; index < utf8.length; index += 1) {
    words[index >> 2] = (words[index >> 2] || 0) | (utf8.charCodeAt(index) << (24 - (index % 4) * 8));
  }
  words[bitLength >> 5] = (words[bitLength >> 5] || 0) | (0x80 << (24 - bitLength % 32));
  words[((bitLength + 64 >> 9) << 4) + 15] = bitLength;

  const constants = [];
  const initial = [];
  let candidate = 2;
  while (constants.length < 64) {
    let prime = true;
    for (let divisor = 2; divisor * divisor <= candidate; divisor += 1) {
      if (candidate % divisor === 0) { prime = false; break; }
    }
    if (prime) {
      if (initial.length < 8) initial.push((Math.sqrt(candidate) * 0x100000000) | 0);
      constants.push((Math.cbrt(candidate) * 0x100000000) | 0);
    }
    candidate += 1;
  }

  let hash = initial;
  for (let offset = 0; offset < words.length; offset += 16) {
    const schedule = new Array(64);
    for (let index = 0; index < 64; index += 1) {
      if (index < 16) schedule[index] = words[offset + index] | 0;
      else {
        const a = schedule[index - 15];
        const b = schedule[index - 2];
        const s0 = rightRotate(a, 7) ^ rightRotate(a, 18) ^ (a >>> 3);
        const s1 = rightRotate(b, 17) ^ rightRotate(b, 19) ^ (b >>> 10);
        schedule[index] = (schedule[index - 16] + s0 + schedule[index - 7] + s1) | 0;
      }
    }

    const working = hash.slice();
    for (let index = 0; index < 64; index += 1) {
      const s1 = rightRotate(working[4], 6) ^ rightRotate(working[4], 11) ^ rightRotate(working[4], 25);
      const choice = (working[4] & working[5]) ^ (~working[4] & working[6]);
      const temp1 = (working[7] + s1 + choice + constants[index] + schedule[index]) | 0;
      const s0 = rightRotate(working[0], 2) ^ rightRotate(working[0], 13) ^ rightRotate(working[0], 22);
      const majority = (working[0] & working[1]) ^ (working[0] & working[2]) ^ (working[1] & working[2]);
      const temp2 = (s0 + majority) | 0;
      working.unshift((temp1 + temp2) | 0);
      working[4] = (working[4] + temp1) | 0;
      working.pop();
    }
    hash = hash.map((value, index) => (value + working[index]) | 0);
  }

  return hash.map((value) => (value >>> 0).toString(16).padStart(8, "0")).join("");
}

export function hashValue(value) {
  return `sha256:${sha256Hex(canonicalJson(value))}`;
}

export function deepClone(value) {
  return JSON.parse(JSON.stringify(value));
}
