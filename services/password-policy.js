function validateNewPassword(password) {
  if (typeof password !== 'string' || [...password].length < 15) {
    return '密码至少需要15个字符';
  }
  if (Buffer.byteLength(password, 'utf8') > 72) {
    return '密码不能超过72字节，中文等字符会占多个字节';
  }
  return null;
}

module.exports = { validateNewPassword };
