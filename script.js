/* ==========================================================================
   CryptoPlay — script.js
   Playfair Cipher engine + UI interactions
   ========================================================================== */

(() => {
  'use strict';

  /* ------------------------------------------------------------------
     DOM references
     ------------------------------------------------------------------ */
  const body = document.body;
  const themeToggle = document.getElementById('themeToggle');

  const keyInput = document.getElementById('keyInput');
  const messageInput = document.getElementById('messageInput');
  const outputBox = document.getElementById('outputBox');
  const errorMsg = document.getElementById('errorMsg');

  const runBtn = document.getElementById('runBtn');
  const runBtnLabel = document.getElementById('runBtnLabel');
  const clearBtn = document.getElementById('clearBtn');
  const copyBtn = document.getElementById('copyBtn');
  const downloadBtn = document.getElementById('downloadBtn');
  const demoBtn = document.getElementById('demoBtn');
  const toast = document.getElementById('toast');
  const toastText = document.getElementById('toastText');

  const modeSwitch = document.querySelector('.mode-switch');
  const modeButtons = document.querySelectorAll('.mode-switch__btn');

  const keyMatrixEl = document.getElementById('keyMatrix');
  const digraphPreviewEl = document.getElementById('digraphPreview');
  const yearEl = document.getElementById('year');

  let currentMode = 'encrypt'; // 'encrypt' | 'decrypt'
  let toastTimer = null;

  /* ------------------------------------------------------------------
     Theme handling
     ------------------------------------------------------------------ */
  function initTheme() {
    const saved = localStorage.getItem('cryptoplay-theme');
    const prefersLight = window.matchMedia('(prefers-color-scheme: light)').matches;
    const theme = saved || (prefersLight ? 'light' : 'dark');
    setTheme(theme);
  }

  function setTheme(theme) {
    body.setAttribute('data-theme', theme);
    themeToggle.setAttribute('aria-pressed', theme === 'light' ? 'true' : 'false');
    localStorage.setItem('cryptoplay-theme', theme);
  }

  themeToggle.addEventListener('click', () => {
    const next = body.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    setTheme(next);
  });

  /* ------------------------------------------------------------------
     Playfair Cipher Engine
     ------------------------------------------------------------------ */
  const ALPHABET = 'ABCDEFGHIKLMNOPQRSTUVWXYZ'; // no J (merged into I)

  /**
   * Sanitizes a key or message: uppercase, letters only, J -> I.
   */
  function sanitize(text) {
    return text
      .toUpperCase()
      .replace(/J/g, 'I')
      .replace(/[^A-Z]/g, '');
  }

  /**
   * Builds the 5x5 Playfair key matrix from a key string.
   * Returns { grid: string[5][5], keyLetters: Set<string> }
   */
  function buildMatrix(key) {
    const cleanKey = sanitize(key);
    const seen = new Set();
    const sequence = [];
    const keyLetters = new Set();

    for (const ch of cleanKey) {
      if (!seen.has(ch)) {
        seen.add(ch);
        sequence.push(ch);
        keyLetters.add(ch);
      }
    }
    for (const ch of ALPHABET) {
      if (!seen.has(ch)) {
        seen.add(ch);
        sequence.push(ch);
      }
    }

    const grid = [];
    for (let r = 0; r < 5; r++) {
      grid.push(sequence.slice(r * 5, r * 5 + 5));
    }

    return { grid, keyLetters };
  }

  /** Finds [row, col] of a letter within the grid. */
  function locate(grid, letter) {
    for (let r = 0; r < 5; r++) {
      const c = grid[r].indexOf(letter);
      if (c !== -1) return [r, c];
    }
    return null;
  }

  /**
   * Splits sanitized plaintext into Playfair digraphs, inserting
   * padding ('X', or 'Q' if the pair is 'XX') where two identical
   * letters would otherwise land in the same pair, and padding a
   * trailing single letter.
   */
  function toDigraphs(text) {
    const letters = sanitize(text).split('');
    const pairs = [];
    let i = 0;

    while (i < letters.length) {
      const a = letters[i];
      let b = letters[i + 1];

      if (b === undefined) {
        pairs.push([a, 'X']);
        i += 1;
        continue;
      }

      if (a === b) {
        const filler = a === 'X' ? 'Q' : 'X';
        pairs.push([a, filler]);
        i += 1; // only consume 'a'; 'b' stays for next pair
      } else {
        pairs.push([a, b]);
        i += 2;
      }
    }

    return pairs;
  }

  /**
   * Encrypts/decrypts a single digraph pair according to Playfair rules.
   * direction: 1 for encrypt (shift forward), -1 for decrypt (shift back)
   */
  function transformPair(grid, [a, b], direction) {
    const [rA, cA] = locate(grid, a);
    const [rB, cB] = locate(grid, b);

    let newA, newB;

    if (rA === rB) {
      // Same row -> shift columns
      newA = grid[rA][(cA + 5 * 5 + direction) % 5];
      newB = grid[rB][(cB + 5 * 5 + direction) % 5];
    } else if (cA === cB) {
      // Same column -> shift rows
      newA = grid[(rA + 5 * 5 + direction) % 5][cA];
      newB = grid[(rB + 5 * 5 + direction) % 5][cB];
    } else {
      // Rectangle -> swap columns, keep rows
      newA = grid[rA][cB];
      newB = grid[rB][cA];
    }

    return newA + newB;
  }

  /**
   * Runs the full Playfair cipher.
   * mode: 'encrypt' | 'decrypt'
   * Returns { result: string, pairs: string[] }
   */
  function playfair(key, message, mode) {
    const cleanKey = sanitize(key);
    const cleanMessage = sanitize(message);

    if (!cleanKey) {
      throw new Error('Please enter a valid alphabetic key.');
    }
    if (!cleanMessage) {
      throw new Error('Please enter a message to process.');
    }

    const { grid } = buildMatrix(cleanKey);
    const pairs = toDigraphs(cleanMessage);
    const direction = mode === 'encrypt' ? 1 : -1;

    const resultPairs = pairs.map((pair) => transformPair(grid, pair, direction));

    return {
      result: resultPairs.join(''),
      pairs: pairs.map((p) => p.join('')),
    };
  }

  /* ------------------------------------------------------------------
     Key Matrix rendering (animated)
     ------------------------------------------------------------------ */
  function renderMatrix(key) {
    const { grid, keyLetters } = buildMatrix(key || 'PLAYFAIR');
    keyMatrixEl.innerHTML = '';

    let delayStep = 0;
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        const letter = grid[r][c];
        const cell = document.createElement('div');
        cell.className = 'matrix-cell';
        if (keyLetters.has(letter)) cell.classList.add('is-key');
        cell.style.animationDelay = `${delayStep * 28}ms`;
        cell.innerHTML = `<span>${letter}</span>`;
        keyMatrixEl.appendChild(cell);
        delayStep++;
      }
    }
  }

  /* ------------------------------------------------------------------
     Digraph preview chips
     ------------------------------------------------------------------ */
  function renderDigraphPreview(pairs) {
    digraphPreviewEl.innerHTML = '';
    pairs.forEach((pair, idx) => {
      const chip = document.createElement('span');
      chip.className = 'digraph-chip';
      chip.style.animationDelay = `${idx * 35}ms`;
      chip.textContent = pair;
      digraphPreviewEl.appendChild(chip);
    });
  }

  /* ------------------------------------------------------------------
     Mode switch (Encrypt / Decrypt)
     ------------------------------------------------------------------ */
  function setMode(mode) {
    currentMode = mode;
    modeSwitch.setAttribute('data-active', mode);

    modeButtons.forEach((btn) => {
      const isActive = btn.dataset.mode === mode;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
    });

    runBtnLabel.textContent = mode === 'encrypt' ? 'Encrypt Message' : 'Decrypt Message';
    messageInput.placeholder =
      mode === 'encrypt'
        ? 'Type your plaintext here...'
        : 'Paste your ciphertext here...';

    clearError();
  }

  modeButtons.forEach((btn) => {
    btn.addEventListener('click', () => setMode(btn.dataset.mode));
  });

  /* ------------------------------------------------------------------
     Run cipher
     ------------------------------------------------------------------ */
  function clearError() {
    errorMsg.textContent = '';
  }

  function showError(message) {
    errorMsg.textContent = message;
    outputBox.value = '';
    digraphPreviewEl.innerHTML = '';
  }

  function runCipher() {
    clearError();
    try {
      const { result, pairs } = playfair(keyInput.value, messageInput.value, currentMode);
      outputBox.value = result;
      renderDigraphPreview(pairs);
      renderMatrix(keyInput.value);
      animateOutput();
    } catch (err) {
      showError(err.message || 'Something went wrong. Please check your input.');
    }
  }

  function animateOutput() {
    outputBox.style.transition = 'none';
    outputBox.style.opacity = '0.3';
    requestAnimationFrame(() => {
      outputBox.style.transition = 'opacity 0.4s ease';
      outputBox.style.opacity = '1';
    });
  }

  runBtn.addEventListener('click', runCipher);

  // Live matrix preview as the user types their key
  keyInput.addEventListener('input', () => {
    renderMatrix(keyInput.value || 'PLAYFAIR');
  });

  // Allow Enter (without shift) in the key field to trigger run
  keyInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runCipher();
    }
  });

  /* ------------------------------------------------------------------
     Clear
     ------------------------------------------------------------------ */
  clearBtn.addEventListener('click', () => {
    keyInput.value = '';
    messageInput.value = '';
    outputBox.value = '';
    digraphPreviewEl.innerHTML = '';
    clearError();
    renderMatrix('PLAYFAIR');
    keyInput.focus();
  });

  /* ------------------------------------------------------------------
     Copy to clipboard
     ------------------------------------------------------------------ */
  function showToast(message) {
    toastText.textContent = message;
    toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.remove('is-visible');
    }, 2200);
  }

  copyBtn.addEventListener('click', async () => {
    const text = outputBox.value;
    if (!text) {
      showToast('Nothing to copy yet');
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      showToast('Copied to clipboard');
    } catch (err) {
      // Fallback for older browsers
      outputBox.select();
      document.execCommand('copy');
      showToast('Copied to clipboard');
    }
  });

  /* ------------------------------------------------------------------
     Download output as .txt
     ------------------------------------------------------------------ */
  downloadBtn.addEventListener('click', () => {
    const text = outputBox.value;
    if (!text) {
      showToast('Nothing to download yet');
      return;
    }

    const filename = `cryptoplay-${currentMode}-${Date.now()}.txt`;
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);

    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    showToast('Output downloaded');
  });

  /* ------------------------------------------------------------------
     Smooth scroll for nav links
     ------------------------------------------------------------------ */
  document.querySelectorAll('.navlink').forEach((link) => {
    link.addEventListener('click', (e) => {
      const targetId = link.getAttribute('href');
      const target = document.querySelector(targetId);
      if (target) {
        e.preventDefault();
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  });

  /* ------------------------------------------------------------------
     Init
     ------------------------------------------------------------------ */
  function init() {
    initTheme();
    setMode('encrypt');
    renderMatrix('PLAYFAIR');
    yearEl.textContent = new Date().getFullYear();
  }
  /* ----------------------------------------------------------
   Demo Examples
---------------------------------------------------------- */

const demoExamples = [
  {
    key: "SECURITY",
    message: "HELLO WORLD"
  },
  {
    key: "PLAYFAIR",
    message: "CRYPTOGRAPHY"
  },
  {
    key: "NETWORK",
    message: "INFORMATION SECURITY"
  },
  {
    key: "ENCRYPT",
    message: "COMPUTER SCIENCE"
  },
  {
    key: "CIPHER",
    message: "PROTECT YOUR DATA"
  },
  {
    key: "DEFENDER",
    message: "KEEP YOUR PASSWORD SAFE"
  },
  {
    key: "FIREWALL",
    message: "WELCOME TO CRYPTOPLAY"
  },
  {
    key: "PRIVACY",
    message: "CLASSICAL CIPHERS"
  }
];

let currentDemo = 0;

demoBtn.addEventListener("click", () => {

    const demo = demoExamples[currentDemo];

    keyInput.value = demo.key;
    messageInput.value = demo.message;

    renderMatrix(demo.key);

    outputBox.value = "";
    digraphPreviewEl.innerHTML = "";
    clearError();

    currentDemo++;

    if (currentDemo >= demoExamples.length) {
        currentDemo = 0;
    }

    keyInput.focus();

});

  document.addEventListener('DOMContentLoaded', init);
})();