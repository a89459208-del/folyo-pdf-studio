import { PDFDocument } from 'pdf-lib';

export interface SamplePdfBundle {
  name: string;
  bytes: Uint8Array;
  pageTexts: string[];
}

const A4_W_PT = 595.28;
const A4_H_PT = 841.89;

// Canvas scale factor for crisp editorial typography while staying lightweight
const CW = 1190;
const CH = 1684;

function canvasToJpgBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Örnek PDF sayfası oluşturulamadı.'));
          return;
        }
        const reader = new FileReader();
        reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
        reader.onerror = () => reject(new Error('Örnek PDF sayfası okunamadı.'));
        reader.readAsArrayBuffer(blob);
      },
      'image/jpeg',
      0.88
    );
  });
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
): number {
  const words = text.split(' ');
  let line = '';
  let cy = y;
  for (let i = 0; i < words.length; i += 1) {
    const test = line ? line + ' ' + words[i] : words[i];
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, cy);
      line = words[i];
      cy += lineHeight;
    } else {
      line = test;
    }
  }
  if (line) {
    ctx.fillText(line, x, cy);
    cy += lineHeight;
  }
  return cy;
}

function drawFooter(ctx: CanvasRenderingContext2D, section: string, pageNum: number, total: number) {
  ctx.strokeStyle = '#e4e4e7';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(92, CH - 104);
  ctx.lineTo(CW - 92, CH - 104);
  ctx.stroke();

  ctx.fillStyle = '#71717a';
  ctx.font = '500 20px "DM Sans", Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('Folyo Yayın Evi  ·  ' + section, 92, CH - 66);

  ctx.textAlign = 'right';
  ctx.font = '500 20px "JetBrains Mono", monospace';
  ctx.fillText(pageNum + ' / ' + total, CW - 92, CH - 66);
}

function renderCoverPage(): { canvas: HTMLCanvasElement; text: string } {
  const canvas = document.createElement('canvas');
  canvas.width = CW;
  canvas.height = CH;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, CW, CH);

  // Subtle architectural header band
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, CW, 24);

  // Geometric editorial mark on top right
  ctx.fillStyle = '#f4f4f5';
  ctx.fillRect(CW - 320, 92, 228, 228);
  ctx.strokeStyle = '#2563eb';
  ctx.lineWidth = 6;
  ctx.strokeRect(CW - 270, 142, 128, 128);
  ctx.fillStyle = '#2563eb';
  ctx.fillRect(CW - 230, 182, 48, 48);

  // Kicker
  ctx.fillStyle = '#2563eb';
  ctx.font = '700 22px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('YILLIK DEĞERLENDİRME  ·  2026', 92, 160);

  // Main Display Title
  ctx.fillStyle = '#09090b';
  ctx.font = '800 84px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText('Ürün Stratejisi', 92, 430);
  ctx.fillText('ve Tasarım', 92, 526);
  ctx.fillText('Raporu', 92, 622);

  // Accent rule
  ctx.fillStyle = '#2563eb';
  ctx.fillRect(92, 678, 120, 8);

  // Subtitle
  ctx.fillStyle = '#52525b';
  ctx.font = '400 32px "DM Sans", Arial, sans-serif';
  drawWrappedText(
    ctx,
    'Çoklu platform deneyimi, performans optimizasyonları ve düşük bellekli mobil cihazlar için sürdürülebilir tasarım standartları üzerine kapsamlı rehber.',
    92,
    756,
    820,
    50
  );

  // Structured visual divider & minimal grid graphic
  const gx = 92;
  const gy = 990;
  const gw = CW - 184;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(gx, gy, gw, 350);
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  ctx.strokeRect(gx, gy, gw, 350);

  ctx.fillStyle = '#0f172a';
  ctx.font = '600 22px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText('Rapor Kapsamı ve Odak Alanları', gx + 48, gy + 64);

  const items = [
    ['01', 'Yönetici Özeti', 'Kullanıcı büyümesi ve temel performans göstergeleri'],
    ['02', 'Tasarım Mimarisi', 'Tipografi, kontrast ilkeleri ve sade arayüz disiplini'],
    ['03', 'Teknik Yol Haritası', 'Android 4.4.4 hafif mod ve bütçe planlaması'],
  ];
  for (let i = 0; i < items.length; i += 1) {
    const ry = gy + 132 + i * 70;
    ctx.fillStyle = '#2563eb';
    ctx.font = '700 22px "JetBrains Mono", monospace';
    ctx.fillText(items[i][0], gx + 48, ry);
    ctx.fillStyle = '#18181b';
    ctx.font = '600 24px "Plus Jakarta Sans", Arial, sans-serif';
    ctx.fillText(items[i][1], gx + 106, ry);
    ctx.fillStyle = '#71717a';
    ctx.font = '400 22px "DM Sans", Arial, sans-serif';
    ctx.fillText(items[i][2], gx + 380, ry);
  }

  // Metadata strip at bottom
  ctx.fillStyle = '#71717a';
  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.fillText('HAZIRLAYAN', 92, 1455);
  ctx.fillText('KONUM', 440, 1455);
  ctx.fillText('TARİH', 760, 1455);
  ctx.fillStyle = '#09090b';
  ctx.font = '600 24px "DM Sans", Arial, sans-serif';
  ctx.fillText('Folyo Ürün Ekibi', 92, 1495);
  ctx.fillText('İstanbul, Türkiye', 440, 1495);
  ctx.fillText('Aralık 2026', 760, 1495);

  drawFooter(ctx, 'Kapak', 1, 4);

  return {
    canvas,
    text: 'Yıllık Değerlendirme 2026. Ürün Stratejisi ve Tasarım Raporu. Çoklu platform deneyimi, performans optimizasyonları ve düşük bellekli mobil cihazlar için sürdürülebilir tasarım standartları üzerine kapsamlı rehber. Yönetici Özeti, Tasarım Mimarisi, Teknik Yol Haritası. Android 4.4.4 hafif mod ve bütçe planlaması. Hazırlayan: Folyo Ürün Ekibi. İstanbul, Türkiye. Aralık 2026.',
  };
}

function renderSummaryPage(): { canvas: HTMLCanvasElement; text: string } {
  const canvas = document.createElement('canvas');
  canvas.width = CW;
  canvas.height = CH;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, CW, CH);

  ctx.fillStyle = '#2563eb';
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.fillText('01. YÖNETİCİ ÖZETİ', 92, 118);

  ctx.fillStyle = '#09090b';
  ctx.font = '700 50px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText('Hız, Erişilebilirlik ve Güven', 92, 186);

  ctx.fillStyle = '#3f3f46';
  ctx.font = '400 26px "DM Sans", Arial, sans-serif';
  let y = drawWrappedText(
    ctx,
    '2026 yılı boyunca belge görüntüleme ve düzenleme akışlarında sadeleşme hedeflendi. Karmaşık menüler kaldırılarak kullanıcıların en sık kullandığı vurgulama, çizim, imza ve filigran araçları tek dokunuşla erişilebilir hale getirildi.',
    92,
    256,
    CW - 184,
    42
  );
  y += 18;
  y = drawWrappedText(
    ctx,
    'Ayrıca eski donanımlarda çalışan Android 4.4.4 cihazlar için bellek kullanımını dörtte bire indiren hafif işleme motoru devreye alındı. Sayfa geçişleri artık tek kanvas katmanı üzerinden yönetilerek kesintisiz okuma deneyimi sağlıyor.',
    92,
    y,
    CW - 184,
    42
  );

  // Metric strip
  const metrics = [
    ['%68', 'Daha Düşük RAM', 'Hafif mod aktifken sayfa başına bellek tüketimi'],
    ['2.4x', 'Hızlı Açılış', 'İlk sayfa görünüm süresi ortalama kazancı'],
    ['%99.2', 'Türkçe Doğruluk', 'İhracat ve arama katmanında eksiksiz karakter desteği'],
  ];
  const cardW = (CW - 184 - 48) / 3;
  const my = y + 44;
  for (let i = 0; i < metrics.length; i += 1) {
    const mx = 92 + i * (cardW + 24);
    ctx.fillStyle = '#f4f4f5';
    ctx.fillRect(mx, my, cardW, 210);
    ctx.fillStyle = '#09090b';
    ctx.font = '800 54px "JetBrains Mono", monospace';
    ctx.fillText(metrics[i][0], mx + 28, my + 78);
    ctx.fillStyle = '#2563eb';
    ctx.font = '700 22px "Plus Jakarta Sans", Arial, sans-serif';
    ctx.fillText(metrics[i][1], mx + 28, my + 122);
    ctx.fillStyle = '#52525b';
    ctx.font = '400 18px "DM Sans", Arial, sans-serif';
    drawWrappedText(ctx, metrics[i][2], mx + 28, my + 156, cardW - 56, 26);
  }

  // Bar Chart Visualization
  const cy = my + 280;
  ctx.fillStyle = '#09090b';
  ctx.font = '700 28px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText('Çeyreklik Belge İşleme Hacmi (Bin Adet)', 92, cy);

  const chartX = 92;
  const chartY = cy + 48;
  const chartW = CW - 184;
  const chartH = 380;

  ctx.strokeStyle = '#e4e4e7';
  ctx.lineWidth = 2;
  for (let g = 0; g <= 4; g += 1) {
    const gy = chartY + (chartH / 4) * g;
    ctx.beginPath();
    ctx.moveTo(chartX, gy);
    ctx.lineTo(chartX + chartW, gy);
    ctx.stroke();
  }

  const bars = [
    { label: 'Ç1 2025', val: 42, color: '#94a3b8' },
    { label: 'Ç2 2025', val: 58, color: '#64748b' },
    { label: 'Ç3 2025', val: 71, color: '#475569' },
    { label: 'Ç4 2025', val: 84, color: '#334155' },
    { label: 'Ç1 2026', val: 112, color: '#2563eb' },
    { label: 'Ç2 2026', val: 138, color: '#1d4ed8' },
  ];
  const barGap = 44;
  const barW = (chartW - barGap * (bars.length + 1)) / bars.length;

  for (let b = 0; b < bars.length; b += 1) {
    const bx = chartX + barGap + b * (barW + barGap);
    const bh = (bars[b].val / 150) * chartH;
    const by = chartY + chartH - bh;
    ctx.fillStyle = bars[b].color;
    ctx.fillRect(bx, by, barW, bh);

    ctx.fillStyle = '#09090b';
    ctx.font = '700 20px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(bars[b].val), bx + barW / 2, by - 14);

    ctx.fillStyle = '#52525b';
    ctx.font = '500 18px "DM Sans", Arial, sans-serif';
    ctx.fillText(bars[b].label, bx + barW / 2, chartY + chartH + 34);
  }
  ctx.textAlign = 'left';

  drawFooter(ctx, 'Yönetici Özeti', 2, 4);

  return {
    canvas,
    text: '01. Yönetici Özeti. Hız, Erişilebilirlik ve Güven. 2026 yılı boyunca belge görüntüleme ve düzenleme akışlarında sadeleşme hedeflendi. Karmaşık menüler kaldırılarak kullanıcıların en sık kullandığı vurgulama, çizim, imza ve filigran araçları tek dokunuşla erişilebilir hale getirildi. Android 4.4.4 cihazlar için bellek kullanımını dörtte bire indiren hafif işleme motoru devreye alındı. %68 daha düşük RAM, 2.4x hızlı açılış, %99.2 Türkçe doğruluk. Çeyreklik belge işleme hacmi bin adet: Ç1 2025 42, Ç2 2025 58, Ç3 2025 71, Ç4 2025 84, Ç1 2026 112, Ç2 2026 138.',
  };
}

function renderDesignPage(): { canvas: HTMLCanvasElement; text: string } {
  const canvas = document.createElement('canvas');
  canvas.width = CW;
  canvas.height = CH;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, CW, CH);

  ctx.fillStyle = '#2563eb';
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.fillText('02. TASARIM MİMARİSİ', 92, 118);

  ctx.fillStyle = '#09090b';
  ctx.font = '700 50px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText('Editoryal Denge ve İlkeler', 92, 186);

  ctx.fillStyle = '#3f3f46';
  ctx.font = '400 26px "DM Sans", Arial, sans-serif';
  let y = drawWrappedText(
    ctx,
    'Bir belge editörünün temel görevi kullanıcının içeriğini öne çıkarmaktır. Bu nedenle tüm araç çubukları yüksek kontrastlı nötr tonlarda tutulmuş, renkli vurgular yalnızca aktif seçimlerde ve birincil eylem düğmelerinde kullanılmıştır.',
    92,
    256,
    CW - 184,
    42
  );

  // Two-column design rules
  const colW = (CW - 184 - 48) / 2;
  const principles = [
    {
      num: 'A',
      title: 'Tipografik Hiyerarşi',
      body: 'Plus Jakarta Sans başlıklar için net yapı sağlarken, DM Sans uzun gövde metinlerinde yüksek okunabilirlik sunar. Sayfa numaraları ve yakınlaştırma oranları JetBrains Mono ile hizalanır.',
    },
    {
      num: 'B',
      title: 'Renk ve Kağıt Modları',
      body: 'Standart beyaz kağıdın yanında uzun okuma seansları için Sepya filtresi, düşük ışıklı ortamlar için ters çevrilmiş Gece Modu ve yaşlı kullanıcılar için Yüksek Kontrast modu bulunur.',
    },
    {
      num: 'C',
      title: 'Dokunmatik Ergonomi',
      body: 'Tüm araç düğmeleri en az 44 piksel dokunma alanına sahiptir. Çizim ve imza panelleri dokunma kilidi kullanarak eski Android WebView ekranlarında istenmeyen kaydırmaları önler.',
    },
    {
      num: 'D',
      title: 'Güvenli Sansürleme',
      body: 'Hassas verilerin üzerini siyah bantla kapatıp "Düzleştirilmiş PDF" seçeneğiyle dışa aktardığınızda alttaki ham metin kalıcı olarak silinir ve kopyalanamaz.',
    },
  ];

  const py = y + 52;
  for (let i = 0; i < principles.length; i += 1) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const px = 92 + col * (colW + 48);
    const pry = py + row * 290;

    ctx.strokeStyle = '#e4e4e7';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px, pry);
    ctx.lineTo(px + colW, pry);
    ctx.stroke();

    ctx.fillStyle = '#2563eb';
    ctx.font = '700 22px "JetBrains Mono", monospace';
    ctx.fillText(principles[i].num, px, pry + 42);

    ctx.fillStyle = '#09090b';
    ctx.font = '700 28px "Plus Jakarta Sans", Arial, sans-serif';
    ctx.fillText(principles[i].title, px + 40, pry + 42);

    ctx.fillStyle = '#52525b';
    ctx.font = '400 23px "DM Sans", Arial, sans-serif';
    drawWrappedText(ctx, principles[i].body, px, pry + 96, colW, 38);
  }

  // Callout note area inviting user to annotate!
  const by = 1090;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(92, by, CW - 184, 300);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 8]);
  ctx.strokeRect(92, by, CW - 184, 300);
  ctx.setLineDash([]);

  ctx.fillStyle = '#475569';
  ctx.font = '600 22px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText('Deneme ve Açıklama Alanı', 132, by + 58);

  ctx.fillStyle = '#64748b';
  ctx.font = '400 22px "DM Sans", Arial, sans-serif';
  drawWrappedText(
    ctx,
    'Soldaki araç çubuğundan Metin, Vurgula, Çizim, Damga veya İmza aracını seçip bu alanın üzerine doğrudan kendi notlarınızı ve imzanızı ekleyerek düzenleyiciyi test edebilirsiniz.',
    132,
    by + 112,
    CW - 264,
    36
  );

  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(132, by + 240);
  ctx.lineTo(540, by + 240);
  ctx.stroke();
  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 18px "JetBrains Mono", monospace';
  ctx.fillText('İMZA VE ONAY ÇİZGİSİ', 132, by + 270);

  drawFooter(ctx, 'Tasarım Mimarisi', 3, 4);

  return {
    canvas,
    text: '02. Tasarım Mimarisi. Editoryal Denge ve İlkeler. Plus Jakarta Sans, DM Sans ve JetBrains Mono tipografik hiyerarşisi. Renk ve Kağıt Modları: Standart, Sepya, Gece Modu, Yüksek Kontrast. Dokunmatik ergonomi ve 44 piksel dokunma alanları. Güvenli sansürleme ve düzleştirilmiş PDF ihracatı. Deneme ve açıklama alanı: Metin, Vurgula, Çizim, Damga veya İmza aracını seçip bu alana not ve imza ekleyebilirsiniz.',
  };
}

function renderBudgetPage(): { canvas: HTMLCanvasElement; text: string } {
  const canvas = document.createElement('canvas');
  canvas.width = CW;
  canvas.height = CH;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, CW, CH);

  ctx.fillStyle = '#2563eb';
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.fillText('03. TEKNİK YOL HARİTASI VE BÜTÇE', 92, 118);

  ctx.fillStyle = '#09090b';
  ctx.font = '700 50px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText('Dağıtım Planı ve Kaynaklar', 92, 186);

  ctx.fillStyle = '#3f3f46';
  ctx.font = '400 26px "DM Sans", Arial, sans-serif';
  drawWrappedText(
    ctx,
    'Aşağıdaki tablo, belge motorunun yeni modüllerini ve Android 4.4.4 uyumluluk optimizasyonlarını kapsayan 2026 yılı bütçe dağılımını özetler.',
    92,
    256,
    CW - 184,
    42
  );

  // Clean Swiss Table
  const tx = 92;
  const ty = 376;
  const tw = CW - 184;
  const colPositions = [0, 340, 620, 820];

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(tx, ty, tw, 64);
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 20px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText('Çalışma Kalemi', tx + colPositions[0] + 24, ty + 39);
  ctx.fillText('Dönem', tx + colPositions[1] + 12, ty + 39);
  ctx.fillText('Durum', tx + colPositions[2] + 12, ty + 39);
  ctx.textAlign = 'right';
  ctx.fillText('Bütçe (TL)', tx + tw - 24, ty + 39);
  ctx.textAlign = 'left';

  const rows = [
    ['PDF Çekirdek Motoru', 'Ç1 2026', 'Tamamlandı', '145.000'],
    ['Android 4.4.4 Hafif Mod', 'Ç1 2026', 'Aktif', '98.500'],
    ['İmza ve Damga Stüdyosu', 'Ç2 2026', 'Tamamlandı', '72.000'],
    ['Güvenli Sansür Motoru', 'Ç2 2026', 'Tamamlandı', '84.000'],
    ['Birleştirme ve Bölme Aracı', 'Ç3 2026', 'Planlandı', '64.500'],
    ['Sesli Okuma (TTS) İyileştirme', 'Ç4 2026', 'İncelemede', '41.000'],
  ];

  for (let r = 0; r < rows.length; r += 1) {
    const ry = ty + 64 + r * 72;
    ctx.fillStyle = r % 2 === 0 ? '#ffffff' : '#f8fafc';
    ctx.fillRect(tx, ry, tw, 72);
    ctx.strokeStyle = '#e4e4e7';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(tx, ry + 72);
    ctx.lineTo(tx + tw, ry + 72);
    ctx.stroke();

    ctx.fillStyle = '#09090b';
    ctx.font = '600 22px "DM Sans", Arial, sans-serif';
    ctx.fillText(rows[r][0], tx + colPositions[0] + 24, ry + 44);
    ctx.fillStyle = '#52525b';
    ctx.font = '500 21px "JetBrains Mono", monospace';
    ctx.fillText(rows[r][1], tx + colPositions[1] + 12, ry + 44);
    ctx.font = '500 21px "DM Sans", Arial, sans-serif';
    ctx.fillText(rows[r][2], tx + colPositions[2] + 12, ry + 44);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#09090b';
    ctx.font = '600 22px "JetBrains Mono", monospace';
    ctx.fillText(rows[r][3], tx + tw - 24, ry + 44);
    ctx.textAlign = 'left';
  }

  // Total Row
  const sumY = ty + 64 + rows.length * 72;
  ctx.fillStyle = '#f4f4f5';
  ctx.fillRect(tx, sumY, tw, 76);
  ctx.fillStyle = '#09090b';
  ctx.font = '700 24px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText('Toplam Yatırım Bütçesi', tx + 24, sumY + 46);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#2563eb';
  ctx.font = '800 28px "JetBrains Mono", monospace';
  ctx.fillText('505.000 TL', tx + tw - 24, sumY + 47);
  ctx.textAlign = 'left';

  // Notes section
  const ny = sumY + 140;
  ctx.fillStyle = '#09090b';
  ctx.font = '700 26px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText('Gizli / Hassas Veri Test Satırı', 92, ny);
  ctx.fillStyle = '#52525b';
  ctx.font = '400 23px "DM Sans", Arial, sans-serif';
  drawWrappedText(
    ctx,
    'Bu satırı "Sansürle" aracı ile kapatıp dışa aktarırken "Düzleştirilmiş PDF" seçeneğini işaretleyerek güvenli redaksiyon özelliğini test edebilirsiniz. Referans Kodu: FLY-2026-8841-ORNEK.',
    92,
    ny + 46,
    CW - 184,
    38
  );

  // Approval Footer
  const ay = 1320;
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(92, ay);
  ctx.lineTo(480, ay);
  ctx.moveTo(710, ay);
  ctx.lineTo(CW - 92, ay);
  ctx.stroke();

  ctx.fillStyle = '#71717a';
  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.fillText('YAYIN DİREKTÖRÜ ONAYI', 92, ay + 34);
  ctx.fillText('TEKNİK MİMAR ONAYI', 710, ay + 34);

  drawFooter(ctx, 'Yol Haritası ve Bütçe', 4, 4);

  return {
    canvas,
    text: '03. Teknik Yol Haritası ve Bütçe. Dağıtım Planı ve Kaynaklar. PDF Çekirdek Motoru 145.000 TL, Android 4.4.4 Hafif Mod 98.500 TL, İmza ve Damga Stüdyosu 72.000 TL, Güvenli Sansür Motoru 84.000 TL, Birleştirme ve Bölme Aracı 64.500 TL, Sesli Okuma İyileştirme 41.000 TL. Toplam yatırım bütçesi 505.000 TL. Gizli ve hassas veri test satırı: Referans Kodu FLY-2026-8841-ORNEK. Sansürle aracı ve Düzleştirilmiş PDF ile güvenli redaksiyon testi yapabilirsiniz.',
  };
}

export async function generateSamplePdf(): Promise<SamplePdfBundle> {
  const rendered = [
    renderCoverPage(),
    renderSummaryPage(),
    renderDesignPage(),
    renderBudgetPage(),
  ];

  const doc = await PDFDocument.create();
  doc.setTitle('2026 Ürün Stratejisi ve Tasarım Raporu');
  doc.setAuthor('Folyo Ürün Ekibi');
  doc.setSubject('Örnek PDF Belgesi');
  doc.setKeywords(['strateji', 'tasarım', 'android 4.4.4', 'bütçe']);

  for (let i = 0; i < rendered.length; i += 1) {
    const jpgBytes = await canvasToJpgBytes(rendered[i].canvas);
    const img = await doc.embedJpg(jpgBytes);
    const page = doc.addPage([A4_W_PT, A4_H_PT]);
    page.drawImage(img, { x: 0, y: 0, width: A4_W_PT, height: A4_H_PT });
  }

  const bytes = await doc.save();
  return {
    name: 'Urun_Stratejisi_2026.pdf',
    bytes,
    pageTexts: rendered.map((r) => r.text),
  };
}
