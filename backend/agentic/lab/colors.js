const paint = (code) => (text) => `\u001B[${code}m${text}\u001B[0m`;
module.exports = {
  red: paint(31),
  green: paint(32),
  yellow: paint(33),
  blue: paint(34),
  purple: paint(35),
};
