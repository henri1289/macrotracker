// Tekent een echte EAN-8/EAN-13 op een canvas, als testbeeld voor de scanner.
const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const inv = (s) => [...s].map((b) => (b === '1' ? '0' : '1')).join('');
const R = L.map(inv);
const G = R.map((s) => [...s].reverse().join(''));
const PAR = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
export function drawEan(code, scale = 3) {
  const d = [...code].map(Number);
  let left;
  let right;
  if (d.length === 13) {
    left = d.slice(1, 7).map((n, i) => (PAR[d[0]][i] === 'L' ? L : G)[n]);
    right = d.slice(7).map((n) => R[n]);
  } else {
    left = d.slice(0, 4).map((n) => L[n]);
    right = d.slice(4).map((n) => R[n]);
  }
  const bits = `101${left.join('')}01010${right.join('')}101`;
  const cv = Object.assign(document.createElement('canvas'), { width: (bits.length + 24) * scale, height: 160 });
  const g = cv.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
  g.fillStyle = '#000';
  [...bits].forEach((b, i) => { if (b === '1') g.fillRect((i + 12) * scale, 15, scale, 130); });
  return cv;
}
