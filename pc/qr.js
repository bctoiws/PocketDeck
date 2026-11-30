// Minimal offline QR Code SVG generator (Byte mode, ECC Level L, Versions 1-6)
(function () {
  'use strict';

  var EC_L = [
    null,
    [19, 7, 1],
    [34, 10, 1],
    [55, 15, 1],
    [80, 20, 1],
    [108, 26, 1],
    [136, 18, 2]
  ];

  var ALIGN_POS = [
    null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34]
  ];

  var GF_EXP = new Uint8Array(512);
  var GF_LOG = new Uint8Array(256);
  (function initGf() {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (var j = 255; j < 512; j++) GF_EXP[j] = GF_EXP[j - 255];
  })();

  function gfMul(a, b) {
    return (a === 0 || b === 0) ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGenerator(deg) {
    var g = [1];
    for (var i = 0; i < deg; i++) {
      var next = new Array(g.length + 1).fill(0);
      var factor = GF_EXP[i];
      for (var j = 0; j < g.length; j++) {
        next[j] ^= g[j];
        next[j + 1] ^= gfMul(g[j], factor);
      }
      g = next;
    }
    return g;
  }

  function rsEncode(data, ecLen) {
    var gen = rsGenerator(ecLen);
    var res = data.slice();
    for (var i = 0; i < ecLen; i++) res.push(0);
    for (var j = 0; j < data.length; j++) {
      var coef = res[j];
      if (coef !== 0) {
        for (var k = 0; k < gen.length; k++) {
          res[j + k] ^= gfMul(gen[k], coef);
        }
      }
    }
    return res.slice(data.length);
  }

  function pickVersion(byteLen) {
    for (var v = 1; v < EC_L.length; v++) {
      if (byteLen + 2 <= EC_L[v][0]) return v;
    }
    return 6;
  }

  function buildData(bytes, ver) {
    var totalData = EC_L[ver][0];
    var bits = [];
    function pushBits(val, len) {
      for (var i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
    }
    pushBits(4, 4); // Byte mode
    pushBits(bytes.length, 8);
    for (var i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);
    var maxBits = totalData * 8;
    pushBits(0, Math.min(4, maxBits - bits.length));
    while (bits.length % 8 !== 0) bits.push(0);
    var out = [];
    for (var j = 0; j < bits.length; j += 8) {
      var b = 0;
      for (var k = 0; k < 8; k++) b = (b << 1) | bits[j + k];
      out.push(b);
    }
    var pad = [0xec, 0x11];
    var p = 0;
    while (out.length < totalData) {
      out.push(pad[p % 2]);
      p++;
    }
    return out;
  }

  function interleave(data, ver) {
    var total = EC_L[ver][0];
    var ecPerBlock = EC_L[ver][1];
    var blocks = EC_L[ver][2];
    var blockSize = Math.floor(total / blocks);
    var extra = total % blocks;
    var dataBlocks = [], ecBlocks = [];
    var idx = 0;
    for (var b = 0; b < blocks; b++) {
      var len = blockSize + (b >= blocks - extra ? 1 : 0);
      var slice = data.slice(idx, idx + len);
      idx += len;
      dataBlocks.push(slice);
      ecBlocks.push(rsEncode(slice, ecPerBlock));
    }
    var res = [];
    var maxD = blockSize + (extra ? 1 : 0);
    for (var i = 0; i < maxD; i++) {
      for (var b1 = 0; b1 < blocks; b1++) if (i < dataBlocks[b1].length) res.push(dataBlocks[b1][i]);
    }
    for (var j = 0; j < ecPerBlock; j++) {
      for (var b2 = 0; b2 < blocks; b2++) res.push(ecBlocks[b2][j]);
    }
    return res;
  }

  function encodeMatrix(text) {
    var bytes = [];
    for (var i = 0; i < text.length; i++) {
      var c = text.charCodeAt(i);
      if (c < 128) bytes.push(c);
      else bytes.push(63);
    }
    var ver = pickVersion(bytes.length);
    var size = ver * 4 + 17;
    var mat = [];
    var reserved = [];
    for (var r = 0; r < size; r++) {
      mat.push(new Uint8Array(size));
      reserved.push(new Uint8Array(size));
    }

    function setMod(r, c, val, res) {
      if (r < 0 || c < 0 || r >= size || c >= size) return;
      mat[r][c] = val ? 1 : 0;
      if (res) reserved[r][c] = 1;
    }

    function finder(r0, c0) {
      for (var dr = -1; dr <= 7; dr++) {
        for (var dc = -1; dc <= 7; dc++) {
          var inBox = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
          var dark = inBox && (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
          setMod(r0 + dr, c0 + dc, dark, true);
        }
      }
    }

    finder(0, 0);
    finder(0, size - 7);
    finder(size - 7, 0);

    var ap = ALIGN_POS[ver];
    for (var a = 0; a < ap.length; a++) {
      for (var b = 0; b < ap.length; b++) {
        var ar = ap[a], ac = ap[b];
        if (reserved[ar][ac]) continue;
        for (var dr = -2; dr <= 2; dr++) {
          for (var dc = -2; dc <= 2; dc++) {
            setMod(ar + dr, ac + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1, true);
          }
        }
      }
    }

    for (var t = 8; t < size - 8; t++) {
      setMod(6, t, t % 2 === 0, true);
      setMod(t, 6, t % 2 === 0, true);
    }
    setMod(size - 8, 8, 1, true);

    // Reserve format info
    for (var f = 0; f < 9; f++) {
      if (f !== 6) {
        reserved[8][f] = 1;
        reserved[f][8] = 1;
      }
    }
    for (var f2 = 0; f2 < 8; f2++) {
      reserved[8][size - 1 - f2] = 1;
      reserved[size - 1 - f2][8] = 1;
    }

    var codewords = interleave(buildData(bytes, ver), ver);
    var bitIdx = 0;
    var up = true;
    for (var col = size - 1; col > 0; col -= 2) {
      if (col === 6) col--;
      for (var step = 0; step < size; step++) {
        var row = up ? size - 1 - step : step;
        for (var dx = 0; dx < 2; dx++) {
          var cc = col - dx;
          if (!reserved[row][cc]) {
            var bit = 0;
            if (bitIdx < codewords.length * 8) {
              bit = (codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
            }
            bitIdx++;
            // Mask 0: (row + cc) % 2 === 0
            if ((row + cc) % 2 === 0) bit ^= 1;
            mat[row][cc] = bit;
          }
        }
      }
      up = !up;
    }

    // Format info for ECC Level L (01) + Mask 0 (000) => 01000 => precomputed BCH + mask 101010000010010 = 0x77c4
    var fmt = 0x77c4;
    for (var k = 0; k < 15; k++) {
      var fb = (fmt >> k) & 1;
      if (k < 6) mat[k][8] = fb;
      else if (k < 8) mat[k + 1][8] = fb;
      else mat[size - 15 + k][8] = fb;

      if (k < 8) mat[8][size - 1 - k] = fb;
      else if (k < 9) mat[8][15 - k] = fb;
      else mat[8][14 - k] = fb;
    }

    return mat;
  }

  window.PocketDeckQrSvg = function (text) {
    var mat = encodeMatrix(String(text || ''));
    var n = mat.length;
    var pad = 2;
    var full = n + pad * 2;
    var rects = [];
    for (var r = 0; r < n; r++) {
      for (var c = 0; c < n; c++) {
        if (mat[r][c]) {
          rects.push('<rect x="' + (c + pad) + '" y="' + (r + pad) + '" width="1" height="1"/>');
        }
      }
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + full + ' ' + full + '" shape-rendering="crispEdges">'
      + '<rect width="' + full + '" height="' + full + '" fill="#ffffff"/>'
      + '<g fill="#1f1b16">' + rects.join('') + '</g></svg>';
  };
})();
