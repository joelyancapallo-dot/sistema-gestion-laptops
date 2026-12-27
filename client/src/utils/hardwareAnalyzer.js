/**
 * Motor de Análisis de Hardware, Relación Calidad-Precio y Comparativa
 * Diseñado para presentaciones educativas frente al cliente (sin exponer costos internos).
 */

export const USE_PROFILES = [
  {
    id: 'estudio',
    label: 'Estudios y Oficina',
    shortLabel: 'Estudios / Oficina',
    description: 'Word, Excel, clases por Zoom, investigación con muchas pestañas y tareas universitarias.',
    weights: { cpu: 0.34, ram: 0.32, storage: 0.22, screen: 0.12 },
    recommendedMin: { ramGb: 8, storageGb: 256, cpuScore: 45 },
    idealSpecs: 'Intel Core i3/i5 o Ryzen 3/5 moderno, 8GB–16GB RAM y SSD NVMe de 256GB–512GB.'
  },
  {
    id: 'negocios',
    label: 'Trabajo y Multitarea',
    shortLabel: 'Negocios / Multitarea',
    description: 'Excel pesado, sistemas contables/ERP, videollamadas, CRM y decenas de pestañas abiertas.',
    weights: { cpu: 0.36, ram: 0.34, storage: 0.20, screen: 0.10 },
    recommendedMin: { ramGb: 16, storageGb: 512, cpuScore: 58 },
    idealSpecs: 'Core i5 o Ryzen 5 de generación reciente, 16GB RAM rápida y SSD NVMe de 512GB.'
  },
  {
    id: 'programacion',
    label: 'Programación e Ingeniería',
    shortLabel: 'Programación / Ing.',
    description: 'IDEs, bases de datos, máquinas virtuales, Docker, compilación y multitarea intensa.',
    weights: { cpu: 0.40, ram: 0.35, storage: 0.17, screen: 0.08 },
    recommendedMin: { ramGb: 16, storageGb: 512, cpuScore: 68 },
    idealSpecs: 'Core i5/i7 o Ryzen 5/7 multinúcleo, 16GB–32GB RAM (ideal Dual Channel) y 512GB+ SSD NVMe.'
  },
  {
    id: 'diseno',
    label: 'Diseño, Arquitectura y Video',
    shortLabel: 'Diseño / AutoCAD',
    description: 'Photoshop, Illustrator, AutoCAD, Revit, Premiere, edición de video y color preciso.',
    weights: { cpu: 0.36, ram: 0.30, storage: 0.16, screen: 0.18 },
    recommendedMin: { ramGb: 16, storageGb: 512, cpuScore: 70 },
    idealSpecs: 'Procesador serie H/HS o i7/Ryzen 7, 16GB+ RAM rápida, SSD NVMe 512GB+ y pantalla Full HD IPS.'
  },
  {
    id: 'gaming',
    label: 'Gaming y Alto Rendimiento',
    shortLabel: 'Gaming / Potencia',
    description: 'Juegos exigentes, renderizado 3D, streaming y máxima fluidez en pantalla.',
    weights: { cpu: 0.38, ram: 0.28, storage: 0.16, screen: 0.18 },
    recommendedMin: { ramGb: 16, storageGb: 512, cpuScore: 76 },
    idealSpecs: 'CPU serie H/HX (i5/i7 o Ryzen 5/7), 16GB+ RAM DDR4/DDR5, SSD NVMe y buena pantalla/gráficos.'
  }
];

/**
 * Obtiene únicamente el precio seguro para mostrar al cliente (jamás costos ni precio mínimo).
 */
export function getClientPrice(laptop) {
  if (!laptop) return 0;
  if (laptop.customClientPrice !== undefined && laptop.customClientPrice !== null && laptop.customClientPrice !== '') {
    const customVal = parseFloat(laptop.customClientPrice);
    if (!Number.isNaN(customVal) && customVal > 0) return customVal;
  }
  if (laptop.en_oferta && laptop.precio_oferta) {
    const oferta = parseFloat(laptop.precio_oferta);
    if (!Number.isNaN(oferta) && oferta > 0) return oferta;
  }
  const vigente = parseFloat(laptop.precio_vigente ?? laptop.precio_sugerido ?? laptop.precio ?? 0);
  return Number.isNaN(vigente) ? 0 : vigente;
}

/**
 * Analiza el procesador a partir del texto del catálogo o ficha personalizada.
 */
export function analyzeCpu(rawCpu = '', overrides = {}) {
  const text = String(rawCpu || '').trim();
  const lower = text.toLowerCase();

  let brand = 'Procesador';
  let tier = 'Estándar';
  let generation = overrides.cpuGen ? Number(overrides.cpuGen) : null;
  let suffix = '';
  let suffixMeaning = 'Uso equilibrado diario';
  let estimatedCores = 4;
  let score = 50;

  // Apple Silicon
  const appleMatch = lower.match(/\bm([1-4])\s*(pro|max|ultra)?\b/);
  if (appleMatch || lower.includes('apple')) {
    brand = 'Apple Silicon';
    const gen = appleMatch ? parseInt(appleMatch[1], 10) : 1;
    const variant = appleMatch?.[2] || '';
    generation = generation || gen;
    tier = `M${gen}${variant ? ' ' + variant.toUpperCase() : ''}`;
    estimatedCores = variant === 'max' ? 14 : variant === 'pro' ? 10 : 8;
    score = Math.min(99, 76 + (gen - 1) * 6 + (variant === 'pro' ? 8 : variant === 'max' ? 14 : 0));
    suffix = variant ? variant.toUpperCase() : 'SoC';
    suffixMeaning = 'Arquitectura ultra eficiente con gran rendimiento y batería superior';
  }
  // Intel Core Ultra
  else if (lower.includes('ultra')) {
    brand = 'Intel Core Ultra';
    const tierMatch = lower.match(/ultra\s*([579])/);
    const tierNum = tierMatch ? parseInt(tierMatch[1], 10) : 5;
    tier = `Ultra ${tierNum}`;
    const modelMatch = lower.match(/\b([12]\d{2})\s*([uhv])?\b/i);
    generation = generation || (modelMatch ? (modelMatch[1].startsWith('2') ? 15 : 14) : 14);
    suffix = (modelMatch?.[2] || (lower.includes('h') ? 'H' : 'U')).toUpperCase();
    estimatedCores = tierNum === 9 ? 16 : tierNum === 7 ? 14 : 12;
    score = Math.min(98, 74 + (tierNum === 9 ? 16 : tierNum === 7 ? 10 : 4) + (suffix === 'H' ? 6 : 0));
  }
  // Intel Core i3 / i5 / i7 / i9
  else if (lower.match(/\bi[3579]\b/) || lower.includes('intel')) {
    brand = 'Intel Core';
    let tierBase = 48;
    if (lower.includes('i9')) { tier = 'Core i9'; tierBase = 76; estimatedCores = 14; }
    else if (lower.includes('i7')) { tier = 'Core i7'; tierBase = 68; estimatedCores = 10; }
    else if (lower.includes('i5')) { tier = 'Core i5'; tierBase = 60; estimatedCores = 8; }
    else if (lower.includes('i3')) { tier = 'Core i3'; tierBase = 46; estimatedCores = 4; }
    else if (lower.includes('celeron') || lower.includes('pentium') || lower.includes('n100') || lower.includes('n200')) {
      tier = lower.includes('n100') || lower.includes('n200') ? 'Intel N-Series' : 'Celeron / Pentium';
      tierBase = lower.includes('n100') || lower.includes('n200') ? 38 : 26;
      estimatedCores = 4;
    }

    // Detectar generación: ej. i5-13420H, i7 1255U, 11va gen, 10th gen
    if (!generation) {
      const model5 = text.match(/\b(1[0-4])\d{2,3}\s*([A-Za-z]{1,2})?\b/);
      const model4 = text.match(/\b([6-9])\d{3}\s*([A-Za-z]{1,2})?\b/);
      const genText = lower.match(/(\d{1,2})\s*(?:va|ta|na|ma|da|a|th|ra)?\s*gen/);
      if (model5) {
        generation = parseInt(model5[1], 10);
        if (model5[2]) suffix = model5[2].toUpperCase();
      } else if (model4) {
        generation = parseInt(model4[1], 10);
        if (model4[2]) suffix = model4[2].toUpperCase();
      } else if (genText) {
        generation = parseInt(genText[1], 10);
      }
    }

    // Sufijo si aún no se detectó
    if (!suffix) {
      const sufMatch = text.match(/\d{3,4}\s*(HX|HS|HK|H|P|U|G7|G4|G1)\b/i);
      if (sufMatch) suffix = sufMatch[1].toUpperCase();
    }

    const effectiveGen = generation || 11;
    // Gran impacto de la generación (clave para explicar por qué un i5 13va supera un i7 8va!)
    const genBonus = (effectiveGen - 8) * 4.2;
    const suffixBonus =
      suffix.startsWith('HX') || suffix === 'HK' ? 11 :
      suffix === 'H' || suffix === 'HS' ? 8 :
      suffix === 'P' ? 4 :
      suffix === 'G7' ? 2 : 0;

    if (effectiveGen >= 12) {
      if (tier === 'Core i5') estimatedCores = suffix.startsWith('H') ? 10 : 10;
      if (tier === 'Core i7') estimatedCores = suffix.startsWith('H') ? 14 : 10;
      if (tier === 'Core i3') estimatedCores = 6;
    } else if (effectiveGen <= 10) {
      if (tier === 'Core i5') estimatedCores = 4;
      if (tier === 'Core i7') estimatedCores = suffix.startsWith('H') ? 6 : 4;
      if (tier === 'Core i3') estimatedCores = 2;
    }

    score = Math.round(Math.max(20, Math.min(98, tierBase + genBonus + suffixBonus)));
  }
  // AMD Ryzen
  else if (lower.includes('ryzen') || lower.includes('amd') || lower.includes('athlon')) {
    brand = 'AMD Ryzen';
    let tierBase = 50;
    if (lower.includes('ryzen 9') || lower.includes('r9')) { tier = 'Ryzen 9'; tierBase = 77; estimatedCores = 12; }
    else if (lower.includes('ryzen 7') || lower.includes('r7')) { tier = 'Ryzen 7'; tierBase = 69; estimatedCores = 8; }
    else if (lower.includes('ryzen 5') || lower.includes('r5')) { tier = 'Ryzen 5'; tierBase = 61; estimatedCores = 6; }
    else if (lower.includes('ryzen 3') || lower.includes('r3')) { tier = 'Ryzen 3'; tierBase = 48; estimatedCores = 4; }
    else if (lower.includes('athlon')) { tier = 'AMD Athlon'; tierBase = 30; estimatedCores = 2; }

    const modelMatch = text.match(/\b([3-9])\d{3}\s*([A-Za-z]{1,2})?\b/);
    let series = null;
    if (modelMatch) {
      series = parseInt(modelMatch[1], 10);
      if (modelMatch[2]) suffix = modelMatch[2].toUpperCase();
    }
    if (!generation && series) {
      // Mapeo intuitivo de serie Ryzen a equivalente generacional
      generation = series;
    }

    const effectiveSeries = series || 5;
    const seriesBonus = (effectiveSeries - 4) * 5.2;
    const suffixBonus =
      suffix === 'HX' ? 11 :
      suffix === 'H' || suffix === 'HS' ? 8 :
      suffix === 'PRO' ? 3 : 0;

    score = Math.round(Math.max(22, Math.min(98, tierBase + seriesBonus + suffixBonus)));
  }

  // Explicación clara del sufijo
  if (suffix === 'HX' || suffix === 'HK') {
    suffixMeaning = 'Serie HX/HK: Potencia extrema de estación de trabajo y gaming pesado';
  } else if (suffix === 'H' || suffix === 'HS') {
    suffixMeaning = 'Serie H/HS: Alto rendimiento sostenido (ideal diseño, ingeniería y cargas fuertes)';
  } else if (suffix === 'P') {
    suffixMeaning = 'Serie P: Balance entre alta potencia y diseño delgado';
  } else if (suffix === 'U' || suffix.startsWith('G')) {
    suffixMeaning = 'Serie U/G: Eficiente, silencioso y optimizado para mayor duración de batería';
  }

  const levelLabel =
    score >= 85 ? 'Alto Rendimiento Pro' :
    score >= 70 ? 'Muy Rápido y Fluido' :
    score >= 55 ? 'Equilibrado y Confiable' :
    score >= 40 ? 'Apto para Tareas Diarias' : 'Básico / Entrada';

  const genLabel =
    brand === 'AMD Ryzen' && generation ? `Serie ${generation}000` :
    brand === 'Apple Silicon' && generation ? `Gen M${generation}` :
    generation ? `${generation}ª Generación` : 'Generación actual';

  return {
    raw: text || 'No especificado',
    brand,
    tier,
    generation,
    genLabel,
    suffix: suffix || 'Estándar',
    suffixMeaning,
    estimatedCores,
    score,
    levelLabel
  };
}

/**
 * Analiza Memoria RAM (capacidad, DDR4/DDR5, velocidad MHz y Dual Channel).
 */
export function analyzeRam(rawRam = '', overrides = {}) {
  const text = String(rawRam || '').trim();
  const lower = text.toLowerCase();

  const gbMatch = lower.match(/(\d+)\s*gb/);
  const gb = overrides.ramGb ? Number(overrides.ramGb) : (gbMatch ? parseInt(gbMatch[1], 10) : 8);

  let ddr = overrides.ramType || '';
  if (!ddr) {
    if (lower.includes('ddr5') || lower.includes('lpddr5')) ddr = 'DDR5';
    else if (lower.includes('ddr4') || lower.includes('lpddr4')) ddr = 'DDR4';
    else if (lower.includes('ddr3')) ddr = 'DDR3';
    else ddr = gb >= 16 ? 'DDR4 / DDR5' : 'DDR4';
  }

  const mhzMatch = lower.match(/(\d{4})\s*mhz/);
  let mhz = overrides.ramMhz ? Number(overrides.ramMhz) : (mhzMatch ? parseInt(mhzMatch[1], 10) : null);
  if (!mhz) {
    if (ddr.includes('DDR5')) mhz = 4800;
    else if (ddr.includes('DDR3')) mhz = 1600;
    else mhz = 3200;
  }

  const dualChannel = overrides.dualChannel !== undefined
    ? Boolean(overrides.dualChannel)
    : (lower.includes('dual') || gb >= 16);

  // Puntaje RAM combinando capacidad (75%) + velocidad/tecnología (25%)
  const capScore =
    gb >= 32 ? 96 :
    gb >= 24 ? 90 :
    gb >= 16 ? 82 :
    gb >= 12 ? 68 :
    gb >= 8 ? 56 : 28;

  const speedBonus =
    mhz >= 5200 ? 12 :
    mhz >= 4800 ? 9 :
    mhz >= 3200 ? 4 :
    mhz >= 2666 ? 1 : -4;

  const score = Math.round(Math.max(20, Math.min(99, capScore + speedBonus + (dualChannel ? 3 : 0))));

  const deskAnalogy =
    gb >= 32 ? 'Mesa gigante: edición 4K, máquinas virtuales, AutoCAD y 50+ pestañas sin esfuerzo.' :
    gb >= 16 ? 'Mesa amplia ideal: 25+ pestañas, Excel pesado, Zoom y diseño simultáneo sin trabas.' :
    gb >= 8 ? 'Mesa estándar: oficina, estudios, clases virtuales y navegación cómoda.' :
    'Mesa pequeña: solo tareas básicas, se satura rápido con varias ventanas.';

  return {
    raw: text || `${gb}GB`,
    gb,
    ddr,
    mhz,
    dualChannel,
    score,
    deskAnalogy
  };
}

/**
 * Analiza Almacenamiento (SSD NVMe vs SATA vs HDD y capacidad).
 */
export function analyzeStorage(rawStorage = '', overrides = {}) {
  const text = String(rawStorage || '').trim();
  const lower = text.toLowerCase();

  let gb = overrides.storageGb ? Number(overrides.storageGb) : 512;
  const tbMatch = lower.match(/(\d+(?:\.\d+)?)\s*tb/);
  const gbMatch = lower.match(/(\d+)\s*gb/);
  if (!overrides.storageGb) {
    if (tbMatch) gb = Math.round(parseFloat(tbMatch[1]) * 1024);
    else if (gbMatch) gb = parseInt(gbMatch[1], 10);
  }

  let type = overrides.storageType || '';
  if (!type) {
    if (lower.includes('nvme') || lower.includes('m.2') || lower.includes('pcie')) type = 'SSD NVMe';
    else if (lower.includes('ssd') || lower.includes('sólido') || lower.includes('solido')) type = 'SSD NVMe / SATA';
    else if (lower.includes('hdd') || lower.includes('mecánico') || lower.includes('mecanico')) type = 'HDD Mecánico';
    else if (lower.includes('emmc')) type = 'eMMC Básico';
    else type = 'SSD NVMe';
  }

  let readSpeedMBs = 3500;
  let bootSeconds = 7;
  let techScore = 82;

  if (type.toLowerCase().includes('nvme')) {
    readSpeedMBs = lower.includes('gen4') || lower.includes('pcie 4') ? 5000 : 3500;
    bootSeconds = 6;
    techScore = 88;
  } else if (type.toLowerCase().includes('ssd')) {
    readSpeedMBs = 550;
    bootSeconds = 12;
    techScore = 72;
  } else if (type.toLowerCase().includes('emmc')) {
    readSpeedMBs = 250;
    bootSeconds = 22;
    techScore = 38;
  } else {
    readSpeedMBs = 110;
    bootSeconds = 45;
    techScore = 25;
  }

  const capBonus = gb >= 1000 ? 11 : gb >= 512 ? 6 : gb >= 256 ? 0 : -12;
  const score = Math.round(Math.max(18, Math.min(99, techScore + capBonus)));

  const capacityLabel = gb >= 1000 ? `${(gb / 1024).toFixed(gb % 1024 === 0 ? 0 : 1)} TB` : `${gb} GB`;

  return {
    raw: text || `${capacityLabel} ${type}`,
    gb,
    capacityLabel,
    type,
    readSpeedMBs,
    bootSeconds,
    score
  };
}

/**
 * Analiza Pantalla y Gráficos.
 */
export function analyzeScreen(rawScreen = '', rawModel = '') {
  const text = String(rawScreen || '').trim();
  const combined = `${text} ${rawModel}`.toLowerCase();

  let score = 68;
  let resolution = 'Full HD (1080p)';
  let panel = 'IPS / Antirreflejo';

  if (combined.includes('4k') || combined.includes('uhd')) {
    resolution = '4K UHD';
    score += 18;
  } else if (combined.includes('2k') || combined.includes('qhd') || combined.includes('2.5k') || combined.includes('2.8k') || combined.includes('retina')) {
    resolution = '2K / QHD+';
    score += 14;
  } else if (combined.includes('fhd') || combined.includes('1080') || combined.includes('full hd')) {
    resolution = 'Full HD (1920×1080)';
    score += 8;
  } else if (combined.includes('hd') && !combined.includes('fhd') && !combined.includes('uhd')) {
    resolution = 'HD (1366×768)';
    score -= 10;
  }

  if (combined.includes('oled')) {
    panel = 'OLED (Colores de cine)';
    score += 14;
  } else if (combined.includes('ips')) {
    panel = 'IPS (Buenos ángulos y color)';
    score += 6;
  }

  const hzMatch = combined.match(/(120|144|165|240)\s*hz/);
  const refreshHz = hzMatch ? parseInt(hzMatch[1], 10) : 60;
  if (refreshHz >= 120) score += 8;

  const hasDedicatedGpu = /(rtx|gtx|radeon rx|mx\d{3}|quadro|arc a\d)/.test(combined);
  if (hasDedicatedGpu) score += 10;

  return {
    raw: text || '15.6" Full HD',
    resolution,
    panel,
    refreshHz,
    hasDedicatedGpu,
    score: Math.round(Math.max(40, Math.min(99, score)))
  };
}

/**
 * Evalúa una laptop completa para un presupuesto y perfil de uso dado.
 */
export function evaluateLaptop(laptop, budget = 2200, profileId = 'estudio', overrides = {}) {
  const profile = USE_PROFILES.find(p => p.id === profileId) || USE_PROFILES[0];
  const price = getClientPrice(laptop);

  const cpu = analyzeCpu(laptop.procesador, overrides);
  const ram = analyzeRam(laptop.ram, overrides);
  const storage = analyzeStorage(laptop.almacenamiento, overrides);
  const screen = analyzeScreen(laptop.pantalla, laptop.modelo);

  // Rendimiento ponderado según el uso del cliente
  const performanceScore = Math.round(
    cpu.score * profile.weights.cpu +
    ram.score * profile.weights.ram +
    storage.score * profile.weights.storage +
    screen.score * profile.weights.screen
  );

  // Índice Calidad-Precio calibrado para el mercado de laptops en Perú (S/ 900 – S/ 6,000)
  // Usa una curva suave para diferenciar claramente cada equipo sin saturar en 99
  const safePrice = Math.max(price, 700);
  const ptsPer100Soles = (performanceScore / (safePrice / 100));
  const efficiencyPart = (ptsPer100Soles / (ptsPer100Soles + 2.6)) * 78;
  const qualityPart = (performanceScore / 100) * 32;
  const rawValueScore = Math.round(Math.max(30, Math.min(97, efficiencyPart + qualityPart + 10)));

  // Ajuste por cercanía al presupuesto del cliente
  let budgetFit = 'en_presupuesto';
  let budgetDiff = price - budget;
  let budgetFitScore = 100;

  if (budget > 0) {
    const ratio = price / budget;
    if (ratio <= 1.0) {
      // Dentro del presupuesto: premiamos aprovechar bien el monto para darle mejor máquina
      budgetFit = ratio < 0.72 ? 'economica' : 'en_presupuesto';
      budgetFitScore = ratio >= 0.78 ? 100 : Math.max(75, 100 - (0.78 - ratio) * 45);
    } else if (ratio <= 1.15) {
      budgetFit = 'estirando';
      budgetFitScore = Math.max(68, 92 - (ratio - 1) * 140);
    } else {
      budgetFit = 'fuera_presupuesto';
      budgetFitScore = Math.max(20, 60 - (ratio - 1.15) * 100);
    }
  }

  // Ranking compuesto para elegir la recomendación #1
  const recommendationScore = Math.round(
    performanceScore * 0.42 +
    rawValueScore * 0.36 +
    budgetFitScore * 0.22
  );

  // Puntos fuertes clave en lenguaje fácil de entender para el cliente
  const highlights = [];
  if (cpu.score >= 72) highlights.push(`Procesador veloz (${cpu.tier} ${cpu.genLabel})`);
  if (ram.gb >= 16) highlights.push(`Amplia RAM de ${ram.gb}GB (${ram.mhz} MHz) para multitarea sin lentitud`);
  if (storage.type.toLowerCase().includes('nvme') || storage.type.toLowerCase().includes('ssd')) {
    highlights.push(`Disco ${storage.type} de ${storage.capacityLabel}: enciende en ~${storage.bootSeconds}s`);
  }
  if (laptop.en_oferta) highlights.push('Precio promocional de liquidación activo');
  if (highlights.length === 0) highlights.push(`Equilibrio práctico para ${profile.shortLabel.toLowerCase()}`);

  return {
    laptop,
    price,
    cpu,
    ram,
    storage,
    screen,
    performanceScore,
    valueScore: rawValueScore,
    ptsPer100Soles: Number(ptsPer100Soles.toFixed(2)),
    budgetFit,
    budgetDiff,
    recommendationScore,
    highlights
  };
}

/**
 * Compara dos laptops evaluadas y genera un veredicto objetivo y transparente.
 */
export function generateComparisonVerdict(evalA, evalB, budget, profileId) {
  if (!evalA || !evalB) return null;
  const profile = USE_PROFILES.find(p => p.id === profileId) || USE_PROFILES[0];

  const cpuDiffPct = Math.round(((evalA.cpu.score - evalB.cpu.score) / Math.max(evalB.cpu.score, 1)) * 100);
  const ramDiffPct = Math.round(((evalA.ram.score - evalB.ram.score) / Math.max(evalB.ram.score, 1)) * 100);
  const storageDiffPct = Math.round(((evalA.storage.score - evalB.storage.score) / Math.max(evalB.storage.score, 1)) * 100);
  const perfDiff = evalA.performanceScore - evalB.performanceScore;
  const priceDiff = evalA.price - evalB.price;
  const valueDiff = evalA.valueScore - evalB.valueScore;

  // Determinar ganador objetivo
  const aWins = (evalA.valueScore + evalA.performanceScore * 0.6) >= (evalB.valueScore + evalB.performanceScore * 0.6);
  const winner = aWins ? evalA : evalB;
  const runnerUp = aWins ? evalB : evalA;

  const reasons = [];

  if (Math.abs(evalA.cpu.score - evalB.cpu.score) >= 5) {
    const faster = evalA.cpu.score > evalB.cpu.score ? evalA : evalB;
    const slower = faster === evalA ? evalB : evalA;
    const pct = Math.round(((faster.cpu.score - slower.cpu.score) / Math.max(slower.cpu.score, 1)) * 100);
    reasons.push(
      `Procesador más capaz: la ${faster.laptop.marca} ${faster.laptop.modelo} (${faster.cpu.tier} ${faster.cpu.genLabel}) rinde aprox. +${pct}% sobre la ${slower.laptop.marca} ${slower.laptop.modelo}, lo que se nota al abrir programas pesados y extender la vida útil del equipo.`
    );
  }

  if (evalA.ram.gb !== evalB.ram.gb || Math.abs(evalA.ram.mhz - evalB.ram.mhz) >= 600) {
    const betterRam = evalA.ram.score >= evalB.ram.score ? evalA : evalB;
    const otherRam = betterRam === evalA ? evalB : evalA;
    reasons.push(
      `Mejor "mesa de trabajo" (RAM): ${betterRam.ram.gb}GB ${betterRam.ram.ddr} (${betterRam.ram.mhz} MHz) frente a ${otherRam.ram.gb}GB (${otherRam.ram.mhz} MHz), evitando congelamientos al trabajar con múltiples pestañas y aplicaciones.`
    );
  }

  if (evalA.storage.score !== evalB.storage.score) {
    const betterSto = evalA.storage.score >= evalB.storage.score ? evalA : evalB;
    reasons.push(
      `Almacenamiento rápido: ${betterSto.storage.capacityLabel} ${betterSto.storage.type} (~${betterSto.storage.readSpeedMBs} MB/s) que permite encender Windows y abrir archivos en pocos segundos.`
    );
  }

  if (Math.abs(priceDiff) >= 50) {
    const cheaper = priceDiff < 0 ? evalA : evalB;
    const costlier = cheaper === evalA ? evalB : evalA;
    const diffAbs = Math.abs(priceDiff);
    if (cheaper === winner) {
      reasons.push(
        `Ahorro inteligente: además de ser superior en calidad-precio, cuesta S/ ${diffAbs.toLocaleString('es-PE')} menos que la ${costlier.laptop.marca} ${costlier.laptop.modelo}.`
      );
    } else {
      reasons.push(
        `Inversión que se justifica: aunque cuesta S/ ${diffAbs.toLocaleString('es-PE')} más, entrega un salto tangible en componentes clave para ${profile.shortLabel.toLowerCase()} que te ahorrará renovar laptop antes de tiempo.`
      );
    }
  }

  // Transparencia honesta (genera muchísima confianza con el cliente)
  const honestNote =
    runnerUp.price < winner.price
      ? `Con total transparencia: si tu prioridad absoluta es gastar el mínimo hoy, la ${runnerUp.laptop.marca} ${runnerUp.laptop.modelo} te ahorra S/ ${(winner.price - runnerUp.price).toLocaleString('es-PE')}, pero sacrifica rendimiento a mediano plazo.`
      : runnerUp.screen.score > winner.screen.score
      ? `Punto a favor de la otra opción: la ${runnerUp.laptop.marca} ${runnerUp.laptop.modelo} destaca ligeramente en pantalla/gráficos, aunque en relación calidad-precio general gana nuestra recomendación.`
      : `Ambas son opciones funcionales, pero por tu presupuesto de S/ ${Number(budget || 0).toLocaleString('es-PE')} y uso en ${profile.label}, la ganadora te da más potencia real por cada sol invertido.`;

  return {
    winner,
    runnerUp,
    aWins,
    metrics: {
      cpuDiffPct,
      ramDiffPct,
      storageDiffPct,
      perfDiff,
      priceDiff,
      valueDiff
    },
    headline: `Veredicto Técnico: ${winner.laptop.marca} ${winner.laptop.modelo} ofrece la mejor relación calidad-precio`,
    summary: `Para un presupuesto de S/ ${Number(budget || 0).toLocaleString('es-PE')} enfocado en ${profile.label}, la ${winner.laptop.marca} ${winner.laptop.modelo} obtiene ${winner.valueScore}/100 en Calidad-Precio (${winner.ptsPer100Soles} pts de rendimiento por cada S/ 100), superando a la ${runnerUp.laptop.marca} ${runnerUp.laptop.modelo} (${runnerUp.valueScore}/100).`,
    reasons,
    honestNote
  };
}

/**
 * Construye un prompt imparcial y transparente para consultar a una IA externa (Gemini / ChatGPT)
 * frente al cliente y validar la recomendación con datos objetivos.
 */
export function buildExternalAIPrompt({ clientName, budget, profileId, evalA, evalB }) {
  const profile = USE_PROFILES.find(p => p.id === profileId) || USE_PROFILES[0];
  const formatSpec = (ev, label) => {
    if (!ev) return '';
    return `${label}: ${ev.laptop.marca} ${ev.laptop.modelo} (${ev.laptop.condicion || 'laptop'})
- Precio: S/ ${ev.price.toLocaleString('es-PE')}
- Procesador: ${ev.cpu.raw} (${ev.cpu.tier}, ${ev.cpu.genLabel})
- Memoria RAM: ${ev.ram.gb}GB ${ev.ram.ddr} (${ev.ram.mhz} MHz)
- Almacenamiento: ${ev.storage.capacityLabel} ${ev.storage.type}
- Pantalla: ${ev.screen.raw}`;
  };

  if (evalA && evalB) {
    return `Actúa como un asesor técnico imparcial de laptops en Perú. Un cliente${clientName ? ` (${clientName})` : ''} tiene un presupuesto aproximado de S/ ${Number(budget || 0).toLocaleString('es-PE')} y busca una laptop principalmente para: ${profile.label} (${profile.description}).

Compara objetivamente estas dos opciones en español claro y fácil de entender (sin tecnicismos innecesarios):

${formatSpec(evalA, 'Opción A')}

${formatSpec(evalB, 'Opción B')}

Por favor responde de forma honesta y directa:
1. ¿Cuál tiene mejor procesador (considerando generación y rendimiento real)?
2. ¿Cuál maneja mejor la multitarea por su memoria RAM y velocidad?
3. ¿Cuál ofrece mejor relación calidad-precio para un presupuesto de S/ ${Number(budget || 0).toLocaleString('es-PE')} y por qué?
4. Da una conclusión final clara en 3 líneas para ayudar al cliente a decidir con seguridad.`;
  }

  return `Actúa como un asesor técnico imparcial de laptops en Perú. Un cliente tiene un presupuesto aproximado de S/ ${Number(budget || 0).toLocaleString('es-PE')} y busca una laptop para: ${profile.label}.

Evalúa objetivamente esta laptop en español sencillo:
${formatSpec(evalA, 'Equipo Evaluado')}

Responde de forma honesta:
1. ¿Qué tan buena es la relación calidad-precio por S/ ${evalA?.price?.toLocaleString('es-PE') || 0}?
2. Explica de forma simple qué tan buenos son su procesador, RAM y SSD para ${profile.label}.
3. ¿Es una compra recomendable y cuántos años de buen rendimiento se puede esperar?`;
}

/**
 * Laptops de demostración (solo si el catálogo no tiene unidades disponibles todavía)
 */
export const DEMO_LAPTOPS = [
  {
    id: 'demo-1',
    marca: 'Lenovo',
    modelo: 'ThinkPad T14 Gen 3',
    numero_serie: 'DEMO-001',
    condicion: 'seminueva',
    procesador: 'Intel Core i5-1245U (12va Gen)',
    ram: '16GB DDR4 3200MHz',
    almacenamiento: '512GB SSD NVMe',
    pantalla: '14" Full HD IPS',
    precio_sugerido: 1850,
    estado: 'disponible',
    isDemo: true
  },
  {
    id: 'demo-2',
    marca: 'HP',
    modelo: 'Victus 15 Pro',
    numero_serie: 'DEMO-002',
    condicion: 'nueva',
    procesador: 'AMD Ryzen 5 7535HS',
    ram: '16GB DDR5 4800MHz',
    almacenamiento: '512GB SSD NVMe',
    pantalla: '15.6" FHD IPS 144Hz RTX 2050',
    precio_sugerido: 2690,
    estado: 'disponible',
    isDemo: true
  },
  {
    id: 'demo-3',
    marca: 'Dell',
    modelo: 'Latitude 5420',
    numero_serie: 'DEMO-003',
    condicion: 'seminueva',
    procesador: 'Intel Core i5-1145G7 (11va Gen)',
    ram: '16GB DDR4 3200MHz',
    almacenamiento: '256GB SSD NVMe',
    pantalla: '14" Full HD IPS',
    precio_sugerido: 1390,
    estado: 'disponible',
    isDemo: true
  }
];
