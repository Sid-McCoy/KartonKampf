import * as THREE from 'three';

export interface CardboardMaterialLibrary {
  cardboardBase: THREE.MeshStandardMaterial;
  cardboardDark: THREE.MeshStandardMaterial;
  cardboardLight: THREE.MeshStandardMaterial;
  cardboardStamped: THREE.MeshStandardMaterial;
  cardboardFlutedEdge: THREE.MeshStandardMaterial;
  packingTapeTan: THREE.MeshStandardMaterial;
  packingTapeYellow: THREE.MeshStandardMaterial;
  cuttingMatFloor: THREE.MeshStandardMaterial;
  workbenchWood: THREE.MeshStandardMaterial;
  workshopWall: THREE.MeshStandardMaterial;
  windowGlow: THREE.MeshStandardMaterial;
  paperWhite: THREE.MeshStandardMaterial;
  newspaper: THREE.MeshStandardMaterial;
  markerRed: THREE.MeshStandardMaterial;
  markerBlack: THREE.MeshStandardMaterial;
  rubberBand: THREE.MeshStandardMaterial;
  metalClip: THREE.MeshStandardMaterial;
  medkitWhite: THREE.MeshStandardMaterial;
  medkitCross: THREE.MeshStandardMaterial;
  ammoAccent: THREE.MeshStandardMaterial;
  enemyFaceRunner: THREE.MeshStandardMaterial;
  enemyFaceOrigami: THREE.MeshStandardMaterial;
  enemyFaceBrute: THREE.MeshStandardMaterial;
  contactShadow: THREE.MeshBasicMaterial;
  // Desk-Giant room materials
  rulerWood: THREE.MeshStandardMaterial;
  notebookRuled: THREE.MeshStandardMaterial;
  stickyNoteTop: THREE.MeshStandardMaterial;
  stickyNoteSide: THREE.MeshStandardMaterial;
  eraserPink: THREE.MeshStandardMaterial;
  eraserBlue: THREE.MeshStandardMaterial;
  bookCoverNavy: THREE.MeshStandardMaterial;
  bookCoverBurgundy: THREE.MeshStandardMaterial;
  bookCoverForest: THREE.MeshStandardMaterial;
  bookCoverOchre: THREE.MeshStandardMaterial;
  bookPages: THREE.MeshStandardMaterial;
  pencilYellow: THREE.MeshStandardMaterial;
  pencilWood: THREE.MeshStandardMaterial;
  sharpenerMetal: THREE.MeshStandardMaterial;
  brassScrew: THREE.MeshStandardMaterial;
  binderBlack: THREE.MeshStandardMaterial;
  dispose: () => void;
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function drawKraftFibers(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  baseHex: string,
  grainAlpha = 0.09
): void {
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);

  // Subtle horizontal corrugation ribs
  for (let y = 0; y < h; y += 8) {
    ctx.fillStyle = y % 16 === 0 ? 'rgba(65, 38, 16, 0.065)' : 'rgba(255, 240, 215, 0.045)';
    ctx.fillRect(0, y, w, 4);
  }

  // Organic kraft paper fibers and flecks
  for (let i = 0; i < 1600; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h;
    const len = 3 + Math.random() * 14;
    const dark = Math.random() > 0.35;
    ctx.fillStyle = dark
      ? `rgba(60, 35, 14, ${grainAlpha * (0.4 + Math.random())})`
      : `rgba(255, 236, 204, ${grainAlpha * 0.8})`;
    ctx.fillRect(x, y, len, 1 + Math.random() * 1.4);
  }
}

function createCorrugatedNormalTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  // Neutral normal RGB(128, 128, 255)
  ctx.fillStyle = 'rgb(128, 128, 255)';
  ctx.fillRect(0, 0, 256, 256);

  // Horizontal wave normal pattern
  for (let y = 0; y < 256; y++) {
    const wave = Math.sin((y / 8) * Math.PI * 2);
    const ny = Math.round(128 + wave * 28);
    ctx.fillStyle = `rgb(128, ${ny}, 248)`;
    ctx.fillRect(0, y, 256, 1);
  }

  // Slight fiber bumps
  for (let i = 0; i < 650; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const nx = 116 + Math.floor(Math.random() * 24);
    const ny = 116 + Math.floor(Math.random() * 24);
    ctx.fillStyle = `rgb(${nx}, ${ny}, 250)`;
    ctx.fillRect(x, y, 4 + Math.random() * 8, 1.5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  // Normal map stays in linear NoColorSpace!
  return tex;
}

function createCardboardTexture(
  baseHex: string,
  stamped: boolean,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  drawKraftFibers(ctx, 512, 512, baseHex, 0.11);

  // Subtle folded edge crease border
  ctx.strokeStyle = 'rgba(72, 42, 18, 0.28)';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 504, 504);

  // Vertical center seam + packing tape strip
  ctx.fillStyle = 'rgba(182, 140, 86, 0.42)';
  ctx.fillRect(232, 0, 48, 512);
  ctx.strokeStyle = 'rgba(92, 60, 28, 0.25)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(256, 0);
  ctx.lineTo(256, 512);
  ctx.stroke();

  if (stamped) {
    // Shipping stamp frame & markings
    ctx.save();
    ctx.strokeStyle = '#3B2516';
    ctx.fillStyle = '#3B2516';
    ctx.lineWidth = 4;

    // Top-left "VORSICHT" box
    ctx.strokeRect(36, 42, 168, 52);
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText('VORSICHT', 52, 77);

    // Up arrows (OBEN)
    const drawArrow = (cx: number, cy: number) => {
      ctx.beginPath();
      ctx.moveTo(cx, cy - 30);
      ctx.lineTo(cx - 16, cy - 4);
      ctx.lineTo(cx - 6, cy - 4);
      ctx.lineTo(cx - 6, cy + 20);
      ctx.lineTo(cx + 6, cy + 20);
      ctx.lineTo(cx + 6, cy - 4);
      ctx.lineTo(cx + 16, cy - 4);
      ctx.closePath();
      ctx.fill();
    };
    drawArrow(362, 82);
    drawArrow(414, 82);
    ctx.fillRect(340, 110, 96, 6);

    // Shipping barcode label bottom-right
    ctx.fillStyle = '#F2E7D3';
    ctx.fillRect(306, 360, 164, 108);
    ctx.strokeStyle = '#2B1D12';
    ctx.lineWidth = 2;
    ctx.strokeRect(306, 360, 164, 108);
    ctx.fillStyle = '#23170F';
    for (let x = 320; x < 454; x += 6) {
      const barW = (x * 7) % 5 === 0 ? 4 : 2;
      ctx.fillRect(x, 384, barW, 54);
    }
    ctx.font = 'bold 14px monospace';
    ctx.fillText('KARTON-ARENA 04', 322, 376);
    ctx.font = '12px monospace';
    ctx.fillText('4018-992-KK', 346, 454);

    // Red fragile warning stripe bottom-left
    ctx.fillStyle = '#A83226';
    ctx.fillRect(38, 412, 152, 36);
    ctx.fillStyle = '#F5EAD6';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('OBEN / TROCKEN', 46, 436);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createFlutedEdgeTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 128);
  ctx.fillStyle = '#9D7147';
  ctx.fillRect(0, 0, 256, 128);

  // Dark flutes simulating exposed corrugated cardboard cross-section
  for (let x = 0; x < 256; x += 12) {
    ctx.fillStyle = '#53351C';
    ctx.beginPath();
    ctx.ellipse(x + 6, 64, 4, 34, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Top & bottom kraft liner layers
  ctx.fillStyle = '#C99E70';
  ctx.fillRect(0, 0, 256, 16);
  ctx.fillRect(0, 112, 256, 16);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createCuttingMatTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  // Classic craft workshop self-healing green cutting mat
  ctx.fillStyle = '#2B5B4E';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle matte speckling
  for (let i = 0; i < 1800; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }

  // Minor grid lines (every 32px)
  ctx.strokeStyle = 'rgba(220, 240, 228, 0.16)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 512; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  // Major grid lines (every 128px)
  ctx.strokeStyle = 'rgba(235, 246, 236, 0.42)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 128) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  // Dashed diagonal craft angle guide
  ctx.strokeStyle = 'rgba(235, 246, 236, 0.22)';
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.moveTo(0, 512);
  ctx.lineTo(512, 0);
  ctx.stroke();
  ctx.setLineDash([]);

  // Ruler tick labels
  ctx.fillStyle = 'rgba(235, 246, 236, 0.5)';
  ctx.font = 'bold 14px monospace';
  ctx.fillText('10', 132, 20);
  ctx.fillText('20', 260, 20);
  ctx.fillText('30', 388, 20);
  ctx.fillText('45°', 240, 272);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createWoodTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#8F603B';
  ctx.fillRect(0, 0, 512, 512);

  for (let y = 0; y < 512; y += 3) {
    const shade = Math.sin(y * 0.08) * 14 + (Math.random() - 0.5) * 12;
    ctx.fillStyle = `rgb(${Math.round(138 + shade)}, ${Math.round(92 + shade * 0.7)}, ${Math.round(54 + shade * 0.5)})`;
    ctx.fillRect(0, y, 512, 3);
  }

  // Plank seams
  ctx.strokeStyle = 'rgba(42, 24, 10, 0.45)';
  ctx.lineWidth = 3;
  for (let y = 128; y < 512; y += 128) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 2);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createNewspaperTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#E8DFCC';
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = '#332C24';
  for (let y = 18; y < 245; y += 10) {
    ctx.fillRect(16, y, 96, 3);
    ctx.fillRect(136, y, 98, 3);
  }
  ctx.fillStyle = '#201B16';
  ctx.fillRect(16, 16, 218, 22);

  // Crinkle lines
  ctx.strokeStyle = 'rgba(80, 65, 45, 0.25)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 18; i++) {
    ctx.beginPath();
    ctx.moveTo(Math.random() * 256, Math.random() * 256);
    ctx.lineTo(Math.random() * 256, Math.random() * 256);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createEnemyFaceTexture(
  variant: 'runner' | 'origami' | 'brute',
  maxAnisotropy: number
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  const bg = variant === 'origami' ? '#DFC39B' : variant === 'brute' ? '#A8784D' : '#C99B6B';
  drawKraftFibers(ctx, 256, 256, bg, 0.08);

  // Subtle box tape forehead strip
  ctx.fillStyle = 'rgba(234, 179, 8, 0.45)';
  ctx.fillRect(0, 8, 256, 28);

  ctx.strokeStyle = '#1E1611';
  ctx.fillStyle = '#1E1611';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (variant === 'runner') {
    // Fierce hand-drawn black marker eyebrows & square eyes
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(46, 76);
    ctx.lineTo(106, 98);
    ctx.moveTo(210, 76);
    ctx.lineTo(150, 98);
    ctx.stroke();

    // Eyes with red marker pupil
    ctx.fillRect(62, 106, 36, 36);
    ctx.fillRect(158, 106, 36, 36);
    ctx.fillStyle = '#DC2626';
    ctx.fillRect(74, 116, 14, 14);
    ctx.fillRect(168, 116, 14, 14);

    // Zig-zag marker mouth
    ctx.strokeStyle = '#1E1611';
    ctx.lineWidth = 11;
    ctx.beginPath();
    ctx.moveTo(64, 188);
    ctx.lineTo(94, 172);
    ctx.lineTo(128, 194);
    ctx.lineTo(162, 172);
    ctx.lineTo(192, 188);
    ctx.stroke();
  } else if (variant === 'origami') {
    // Sharp mischievous triangular eyes
    ctx.beginPath();
    ctx.moveTo(48, 84);
    ctx.lineTo(108, 116);
    ctx.lineTo(54, 132);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(208, 84);
    ctx.lineTo(148, 116);
    ctx.lineTo(202, 132);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#FACC15';
    ctx.beginPath();
    ctx.arc(76, 114, 8, 0, Math.PI * 2);
    ctx.arc(180, 114, 8, 0, Math.PI * 2);
    ctx.fill();

    // Sharp smirk
    ctx.strokeStyle = '#1E1611';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(74, 182);
    ctx.quadraticCurveTo(128, 214, 182, 172);
    ctx.stroke();
  } else {
    // Heavy brute visor & red warning paint
    ctx.fillStyle = '#B91C1C';
    ctx.fillRect(24, 82, 208, 52);
    ctx.strokeStyle = '#1E1611';
    ctx.lineWidth = 10;
    ctx.strokeRect(24, 82, 208, 52);

    // Glowing yellow taped visor eyes
    ctx.fillStyle = '#FEF08A';
    ctx.fillRect(48, 96, 56, 24);
    ctx.fillRect(152, 96, 56, 24);

    // Heavy grill mouth
    ctx.fillStyle = '#1E1611';
    ctx.fillRect(58, 168, 140, 44);
    ctx.fillStyle = '#D9B68C';
    for (let x = 72; x <= 176; x += 26) {
      ctx.fillRect(x, 176, 12, 28);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 10, 64, 64, 60);
  grad.addColorStop(0, 'rgba(18, 12, 8, 0.58)');
  grad.addColorStop(0.55, 'rgba(18, 12, 8, 0.28)');
  grad.addColorStop(1, 'rgba(18, 12, 8, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

function createRulerWoodTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(1024, 256);
  // Warm varnished beechwood ruler face
  ctx.fillStyle = '#D9B178';
  ctx.fillRect(0, 0, 1024, 256);

  // Fine wood grain lines
  for (let y = 0; y < 256; y += 3) {
    const shift = Math.sin(y * 0.14) * 9 + (Math.random() - 0.5) * 6;
    ctx.fillStyle = `rgba(${Math.round(145 + shift)}, ${Math.round(98 + shift * 0.7)}, ${Math.round(52 + shift * 0.4)}, 0.16)`;
    ctx.fillRect(0, y, 1024, 2);
  }

  // Slight beveled darker measurement strip along top edge
  ctx.fillStyle = 'rgba(128, 86, 44, 0.16)';
  ctx.fillRect(0, 0, 1024, 78);

  // Crisp millimeter & centimeter markings along top and bottom edge
  ctx.fillStyle = '#241911';
  const totalCm = 20;
  const marginX = 32;
  const usableW = 1024 - marginX * 2;
  const cmStep = usableW / totalCm;

  ctx.font = 'bold 28px monospace';
  ctx.textAlign = 'center';
  for (let cm = 0; cm <= totalCm; cm++) {
    const x = marginX + cm * cmStep;
    // Major cm tick
    ctx.fillRect(x - 2, 0, 4, 54);
    ctx.fillRect(x - 2, 224, 4, 32);
    if (cm % 2 === 0) {
      ctx.fillText(String(cm), x, 92);
    }
    if (cm < totalCm) {
      // Half-cm tick
      ctx.fillRect(x + cmStep * 0.5 - 1.5, 0, 3, 38);
      // 1mm sub-ticks
      for (let mm = 1; mm < 10; mm++) {
        if (mm === 5) continue;
        ctx.fillRect(x + cmStep * (mm / 10) - 0.75, 0, 1.5, 22);
      }
    }
  }

  // Classic workshop ruler branding stamp
  ctx.fillStyle = 'rgba(42, 27, 16, 0.62)';
  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('WERKSTATT-MASSSTAB · 30 CM', 64, 178);
  ctx.strokeStyle = 'rgba(42, 27, 16, 0.45)';
  ctx.lineWidth = 3;
  ctx.strokeRect(18, 126, 988, 76);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createNotebookRuledTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#F6F1E4';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle paper fiber grain
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(90, 72, 48, 0.03)' : 'rgba(255, 255, 255, 0.06)';
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 6, 1.5);
  }

  // Light blue ruled grid lines
  ctx.strokeStyle = 'rgba(72, 128, 178, 0.34)';
  ctx.lineWidth = 1.5;
  for (let y = 44; y < 500; y += 28) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }
  for (let x = 44; x < 500; x += 28) {
    ctx.strokeStyle = 'rgba(72, 128, 178, 0.16)';
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }

  // Red vertical margin line
  ctx.strokeStyle = 'rgba(196, 56, 52, 0.52)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(74, 0);
  ctx.lineTo(74, 512);
  ctx.stroke();

  // Hand-sketched tactical craft notes on the page
  ctx.strokeStyle = 'rgba(38, 30, 22, 0.55)';
  ctx.lineWidth = 3;
  ctx.strokeRect(118, 86, 134, 84);
  ctx.beginPath();
  ctx.moveTo(118, 170);
  ctx.lineTo(252, 86);
  ctx.moveTo(286, 114);
  ctx.lineTo(432, 114);
  ctx.moveTo(286, 142);
  ctx.lineTo(408, 142);
  ctx.moveTo(118, 226);
  ctx.lineTo(390, 226);
  ctx.moveTo(118, 254);
  ctx.lineTo(348, 254);
  ctx.stroke();

  // Binder punch holes on top margin
  ctx.fillStyle = '#4B3A2C';
  for (let x = 48; x <= 464; x += 52) {
    ctx.beginPath();
    ctx.arc(x, 22, 8, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createStickyNoteTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#F7DF6E';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle adhesive top band
  ctx.fillStyle = 'rgba(202, 166, 36, 0.24)';
  ctx.fillRect(0, 0, 512, 74);

  // Hand-drawn black marker checklist / doodle
  ctx.strokeStyle = '#2B2118';
  ctx.fillStyle = '#2B2118';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.font = 'bold 42px sans-serif';
  ctx.fillText('DECKUNG!', 54, 138);

  // Underlined scribble + checklist boxes
  ctx.beginPath();
  ctx.moveTo(52, 154);
  ctx.lineTo(290, 148);
  ctx.stroke();

  const itemsY = [220, 295, 370];
  for (let i = 0; i < itemsY.length; i++) {
    const y = itemsY[i];
    ctx.strokeRect(56, y - 28, 34, 34);
    if (i < 2) {
      ctx.beginPath();
      ctx.moveTo(62, y - 10);
      ctx.lineTo(72, y);
      ctx.lineTo(94, y - 26);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(116, y - 10);
    ctx.lineTo(395 - i * 42, y - 14 + i * 3);
    ctx.stroke();
  }

  // Red marker target star in bottom-right
  ctx.strokeStyle = '#B82924';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(412, 412, 42, 0, Math.PI * 2);
  ctx.moveTo(412, 358);
  ctx.lineTo(412, 466);
  ctx.moveTo(358, 412);
  ctx.lineTo(466, 412);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createBookPagesTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#EFE6D1';
  ctx.fillRect(0, 0, 256, 256);

  // Dense horizontal page-edge lines
  for (let y = 0; y < 256; y += 4) {
    const alpha = 0.08 + ((y * 13) % 7) * 0.025;
    ctx.fillStyle = `rgba(92, 68, 40, ${alpha.toFixed(3)})`;
    ctx.fillRect(0, y, 256, 1.5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createBookClothTexture(baseHex: string, maxAnisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle woven linen grain
  for (let y = 0; y < 256; y += 4) {
    ctx.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(0, y, 256, 2);
  }
  for (let x = 0; x < 256; x += 6) {
    ctx.fillStyle = 'rgba(0,0,0,0.035)';
    ctx.fillRect(x, 0, 2, 256);
  }

  // Gold-tinted embossed frame trim
  ctx.strokeStyle = 'rgba(232, 198, 122, 0.36)';
  ctx.lineWidth = 4;
  ctx.strokeRect(18, 18, 220, 220);
  ctx.strokeRect(28, 28, 200, 200);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createCardboardMaterialLibrary(
  renderer: THREE.WebGLRenderer
): CardboardMaterialLibrary {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const textures: THREE.Texture[] = [];
  const materials: THREE.Material[] = [];

  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const normalMap = trackTex(createCorrugatedNormalTexture(maxAniso));
  const baseTex = trackTex(createCardboardTexture('#C79A6B', false, maxAniso));
  const darkTex = trackTex(createCardboardTexture('#9E7147', false, maxAniso));
  const lightTex = trackTex(createCardboardTexture('#DBB78B', false, maxAniso));
  const stampedTex = trackTex(createCardboardTexture('#C59667', true, maxAniso));
  const flutedTex = trackTex(createFlutedEdgeTexture(maxAniso));
  const matFloorTex = trackTex(createCuttingMatTexture(maxAniso));
  const woodTex = trackTex(createWoodTexture(maxAniso));
  const newsTex = trackTex(createNewspaperTexture(maxAniso));
  const faceRunnerTex = trackTex(createEnemyFaceTexture('runner', maxAniso));
  const faceOrigamiTex = trackTex(createEnemyFaceTexture('origami', maxAniso));
  const faceBruteTex = trackTex(createEnemyFaceTexture('brute', maxAniso));
  const shadowTex = trackTex(createContactShadowTexture());

  const cardboardBase = trackMat(
    new THREE.MeshStandardMaterial({
      map: baseTex,
      normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.9,
      metalness: 0.0,
    })
  );

  const cardboardDark = trackMat(
    new THREE.MeshStandardMaterial({
      map: darkTex,
      normalMap,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughness: 0.92,
      metalness: 0.0,
    })
  );

  const cardboardLight = trackMat(
    new THREE.MeshStandardMaterial({
      map: lightTex,
      normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.86,
      metalness: 0.0,
    })
  );

  const cardboardStamped = trackMat(
    new THREE.MeshStandardMaterial({
      map: stampedTex,
      normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.89,
      metalness: 0.0,
    })
  );

  const cardboardFlutedEdge = trackMat(
    new THREE.MeshStandardMaterial({
      map: flutedTex,
      roughness: 0.95,
      metalness: 0.0,
    })
  );

  // Contrast roughness: glossy packing tape vs matte cardboard (delta >= 0.6)
  const packingTapeTan = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd4a96a,
      roughness: 0.24,
      metalness: 0.08,
    })
  );

  const packingTapeYellow = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xeab308,
      roughness: 0.26,
      metalness: 0.06,
    })
  );

  const cuttingMatFloor = trackMat(
    new THREE.MeshStandardMaterial({
      map: matFloorTex,
      roughness: 0.78,
      metalness: 0.04,
    })
  );

  const workbenchWood = trackMat(
    new THREE.MeshStandardMaterial({
      map: woodTex,
      roughness: 0.62,
      metalness: 0.04,
    })
  );

  const workshopWall = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd9cbb6,
      roughness: 0.92,
      metalness: 0.0,
    })
  );

  const windowGlow = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff5db,
      emissive: 0xffe4b3,
      emissiveIntensity: 0.75,
      roughness: 0.2,
      metalness: 0.0,
    })
  );

  const paperWhite = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf4eee1,
      roughness: 0.84,
      metalness: 0.0,
    })
  );

  const newspaper = trackMat(
    new THREE.MeshStandardMaterial({
      map: newsTex,
      roughness: 0.88,
      metalness: 0.0,
    })
  );

  const markerRed = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc82b24,
      roughness: 0.52,
      metalness: 0.04,
    })
  );

  const markerBlack = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x221a14,
      roughness: 0.65,
      metalness: 0.05,
    })
  );

  const rubberBand = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      roughness: 0.48,
      metalness: 0.0,
    })
  );

  const metalClip = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd1d5db,
      roughness: 0.25,
      metalness: 0.88,
    })
  );

  const medkitWhite = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf7f2e7,
      roughness: 0.42,
      metalness: 0.02,
    })
  );

  const medkitCross = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      emissive: 0x5c0c0c,
      emissiveIntensity: 0.3,
      roughness: 0.35,
      metalness: 0.05,
    })
  );

  const ammoAccent = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xeab308,
      emissive: 0x5c4200,
      emissiveIntensity: 0.25,
      roughness: 0.3,
      metalness: 0.1,
    })
  );

  const enemyFaceRunner = trackMat(
    new THREE.MeshStandardMaterial({
      map: faceRunnerTex,
      normalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: 0.85,
      metalness: 0.0,
    })
  );

  const enemyFaceOrigami = trackMat(
    new THREE.MeshStandardMaterial({
      map: faceOrigamiTex,
      normalMap,
      normalScale: new THREE.Vector2(0.3, 0.3),
      roughness: 0.8,
      metalness: 0.0,
    })
  );

  const enemyFaceBrute = trackMat(
    new THREE.MeshStandardMaterial({
      map: faceBruteTex,
      normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.86,
      metalness: 0.0,
    })
  );

  const contactShadow = trackMat(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.65,
    })
  );

  // Desk-Giant room procedural textures & materials
  const rulerTex = trackTex(createRulerWoodTexture(maxAniso));
  const notebookTex = trackTex(createNotebookRuledTexture(maxAniso));
  const stickyTopTex = trackTex(createStickyNoteTexture(maxAniso));
  const bookPagesTex = trackTex(createBookPagesTexture(maxAniso));
  const bookNavyTex = trackTex(createBookClothTexture('#273B59', maxAniso));
  const bookBurgundyTex = trackTex(createBookClothTexture('#7A2C32', maxAniso));
  const bookForestTex = trackTex(createBookClothTexture('#2D5240', maxAniso));
  const bookOchreTex = trackTex(createBookClothTexture('#B37A2D', maxAniso));

  const rulerWood = trackMat(
    new THREE.MeshStandardMaterial({
      map: rulerTex,
      roughness: 0.44,
      metalness: 0.04,
    })
  );

  const notebookRuled = trackMat(
    new THREE.MeshStandardMaterial({
      map: notebookTex,
      roughness: 0.86,
      metalness: 0.0,
    })
  );

  const stickyNoteTop = trackMat(
    new THREE.MeshStandardMaterial({
      map: stickyTopTex,
      roughness: 0.84,
      metalness: 0.0,
    })
  );

  const stickyNoteSide = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe9cf5c,
      roughness: 0.88,
      metalness: 0.0,
    })
  );

  const eraserPink = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd66b68,
      roughness: 0.94,
      metalness: 0.0,
    })
  );

  const eraserBlue = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x45698f,
      roughness: 0.93,
      metalness: 0.0,
    })
  );

  const bookCoverNavy = trackMat(
    new THREE.MeshStandardMaterial({
      map: bookNavyTex,
      roughness: 0.82,
      metalness: 0.02,
    })
  );

  const bookCoverBurgundy = trackMat(
    new THREE.MeshStandardMaterial({
      map: bookBurgundyTex,
      roughness: 0.82,
      metalness: 0.02,
    })
  );

  const bookCoverForest = trackMat(
    new THREE.MeshStandardMaterial({
      map: bookForestTex,
      roughness: 0.82,
      metalness: 0.02,
    })
  );

  const bookCoverOchre = trackMat(
    new THREE.MeshStandardMaterial({
      map: bookOchreTex,
      roughness: 0.8,
      metalness: 0.03,
    })
  );

  const bookPages = trackMat(
    new THREE.MeshStandardMaterial({
      map: bookPagesTex,
      roughness: 0.88,
      metalness: 0.0,
    })
  );

  const pencilYellow = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe6ab1e,
      roughness: 0.36,
      metalness: 0.06,
    })
  );

  const pencilWood = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd9b082,
      roughness: 0.78,
      metalness: 0.0,
    })
  );

  const sharpenerMetal = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb6bec6,
      roughness: 0.3,
      metalness: 0.84,
    })
  );

  const brassScrew = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd4a545,
      roughness: 0.24,
      metalness: 0.88,
    })
  );

  const binderBlack = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x24262a,
      roughness: 0.46,
      metalness: 0.56,
    })
  );

  return {
    cardboardBase,
    cardboardDark,
    cardboardLight,
    cardboardStamped,
    cardboardFlutedEdge,
    packingTapeTan,
    packingTapeYellow,
    cuttingMatFloor,
    workbenchWood,
    workshopWall,
    windowGlow,
    paperWhite,
    newspaper,
    markerRed,
    markerBlack,
    rubberBand,
    metalClip,
    medkitWhite,
    medkitCross,
    ammoAccent,
    enemyFaceRunner,
    enemyFaceOrigami,
    enemyFaceBrute,
    contactShadow,
    rulerWood,
    notebookRuled,
    stickyNoteTop,
    stickyNoteSide,
    eraserPink,
    eraserBlue,
    bookCoverNavy,
    bookCoverBurgundy,
    bookCoverForest,
    bookCoverOchre,
    bookPages,
    pencilYellow,
    pencilWood,
    sharpenerMetal,
    brassScrew,
    binderBlack,
    dispose: () => {
      textures.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
