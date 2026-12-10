/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
// Procedural 2D Canvas Models for Valuables and Kitchenware (Pots, Kettles, Plates, Cutlery, Mugs)
import { drawShadow, drawGlossBand } from './itemGraphicShared';
import { drawKitchenwareRedrawItem } from './kitchenwareRedraw';

export function drawKitchenAndValuableItem(
  ctx: CanvasRenderingContext2D,
  itemId: string,
  item?: any
): boolean {
  if (drawKitchenwareRedrawItem(ctx, itemId, item)) {
    return true;
  }

  switch (itemId) {
    // ==========================================
    // === 0. BANKNOTES AND COINS (НАЛИЧНЫЕ ДЕНЬГИ И МОНЕТЫ) ===
    // ==========================================

    // 5000 Rubles Banknote (Хабаровск, 5000 ₽)
    case 'cash_5000': {
      drawShadow(ctx, 10, 3.5, 9, 0.28);

      // Banknote paper base (Khabarovsk Red-Orange / Terracotta)
      const noteGrad = ctx.createLinearGradient(-9.5, -5.5, 9.5, 5.5);
      noteGrad.addColorStop(0, '#7f1d1d');
      noteGrad.addColorStop(0.2, '#c2410c');
      noteGrad.addColorStop(0.6, '#ea580c');
      noteGrad.addColorStop(0.85, '#f97316');
      noteGrad.addColorStop(1, '#9a3412');
      ctx.fillStyle = noteGrad;
      ctx.beginPath();
      ctx.roundRect(-9.5, -5.2, 19, 10.4, 0.8);
      ctx.fill();

      // Outer micro-guilloche border frame
      ctx.strokeStyle = '#fca5a5';
      ctx.lineWidth = 0.5;
      ctx.strokeRect(-9.0, -4.7, 18, 9.4);

      // Watermark oval field (pale cream)
      ctx.fillStyle = 'rgba(254, 242, 242, 0.35)';
      ctx.beginPath();
      ctx.ellipse(-6.0, 0, 2.4, 4.0, 0, 0, Math.PI * 2);
      ctx.fill();

      // Iridescent / Optical Variable Green Hologram Emblem (Khabarovsk Crest)
      const holoGrad = ctx.createRadialGradient(4.5, -1.5, 0.5, 4.5, -1.5, 3.0);
      holoGrad.addColorStop(0, '#86efac');
      holoGrad.addColorStop(0.5, '#15803d');
      holoGrad.addColorStop(1, '#064e3b');
      ctx.fillStyle = holoGrad;
      ctx.beginPath();
      ctx.ellipse(4.8, -1.2, 2.2, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();

      // Vertical holographic security strip
      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.fillRect(-1.5, -5.2, 1.2, 10.4);

      // Khabarovsk Amur Bridge arches silhouette
      ctx.strokeStyle = '#7c2d12';
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.moveTo(-3, 1.5);
      ctx.quadraticCurveTo(-1.5, 0, 0, 1.5);
      ctx.quadraticCurveTo(1.5, 0, 3, 1.5);
      ctx.quadraticCurveTo(4.5, 0, 6, 1.5);
      ctx.stroke();

      // "5000" denomination numeral
      ctx.fillStyle = '#fef2f2';
      ctx.font = 'bold 3.6px monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText('5000', 8.2, 2.8);

      // Bank of Russia small text
      ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
      ctx.font = 'bold 1.4px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('БР', -8.5, -3.2);

      drawGlossBand(ctx, -7, -4.5, 2.0, 9.4, 0.18);
      return true;
    }

    // 2000 Rubles Banknote (Владивосток, 2000 ₽)
    case 'cash_2000': {
      drawShadow(ctx, 10, 3.5, 9, 0.28);

      // Pacific Ocean Blue / Cyan
      const noteGrad = ctx.createLinearGradient(-9.5, -5.5, 9.5, 5.5);
      noteGrad.addColorStop(0, '#0c4a6e');
      noteGrad.addColorStop(0.3, '#0284c7');
      noteGrad.addColorStop(0.7, '#0ea5e9');
      noteGrad.addColorStop(1, '#0369a1');
      ctx.fillStyle = noteGrad;
      ctx.beginPath();
      ctx.roundRect(-9.5, -5.2, 19, 10.4, 0.8);
      ctx.fill();

      // Border frame
      ctx.strokeStyle = '#bae6fd';
      ctx.lineWidth = 0.5;
      ctx.strokeRect(-9.0, -4.7, 18, 9.4);

      // Watermark field
      ctx.fillStyle = 'rgba(240, 249, 255, 0.35)';
      ctx.beginPath();
      ctx.ellipse(-6.0, 0, 2.4, 4.0, 0, 0, Math.PI * 2);
      ctx.fill();

      // Russian Bridge cable pylon
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(1.5, -3.5); ctx.lineTo(1.5, 3.5);
      ctx.moveTo(1.5, -2.5); ctx.lineTo(-2.0, 3.0);
      ctx.moveTo(1.5, -2.5); ctx.lineTo(5.0, 3.0);
      ctx.stroke();

      // Optical ring / planet cosmodrome seal
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.arc(5.2, -1.5, 1.8, 0, Math.PI * 2);
      ctx.stroke();

      // "2000" numeral
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 3.6px monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText('2000', 8.2, 2.8);

      drawGlossBand(ctx, -7, -4.5, 2.0, 9.4, 0.18);
      return true;
    }

    // 1000 Rubles Banknote (Ярославль, 1000 ₽)
    case 'cash_1000': {
      drawShadow(ctx, 10, 3.5, 9, 0.28);

      // Yaroslavl Teal / Emerald Green
      const noteGrad = ctx.createLinearGradient(-9.5, -5.5, 9.5, 5.5);
      noteGrad.addColorStop(0, '#064e3b');
      noteGrad.addColorStop(0.3, '#059669');
      noteGrad.addColorStop(0.7, '#10b981');
      noteGrad.addColorStop(1, '#047857');
      ctx.fillStyle = noteGrad;
      ctx.beginPath();
      ctx.roundRect(-9.5, -5.2, 19, 10.4, 0.8);
      ctx.fill();

      ctx.strokeStyle = '#a7f3d0';
      ctx.lineWidth = 0.5;
      ctx.strokeRect(-9.0, -4.7, 18, 9.4);

      // Watermark field
      ctx.fillStyle = 'rgba(236, 253, 245, 0.35)';
      ctx.beginPath();
      ctx.ellipse(-6.0, 0, 2.4, 4.0, 0, 0, Math.PI * 2);
      ctx.fill();

      // Yaroslav the Wise monument silhouette
      ctx.fillStyle = '#064e3b';
      ctx.fillRect(-0.5, -2.5, 2.0, 5.5);
      ctx.beginPath();
      ctx.arc(0.5, -3.2, 1.0, 0, Math.PI * 2);
      ctx.fill();

      // Holographic Bear Shield Crest
      const bearGrad = ctx.createRadialGradient(4.8, -1.5, 0.5, 4.8, -1.5, 2.5);
      bearGrad.addColorStop(0, '#5eead4');
      bearGrad.addColorStop(0.5, '#0f766e');
      bearGrad.addColorStop(1, '#134e4a');
      ctx.fillStyle = bearGrad;
      ctx.beginPath();
      ctx.roundRect(3.5, -2.8, 2.8, 3.2, 0.6);
      ctx.fill();

      // "1000" numeral
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 3.6px monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText('1000', 8.2, 2.8);

      drawGlossBand(ctx, -7, -4.5, 2.0, 9.4, 0.18);
      return true;
    }

    // 500 Rubles Banknote (Архангельск, 500 ₽)
    case 'cash_500': {
      drawShadow(ctx, 10, 3.5, 9, 0.28);

      // Arkhangelsk Violet / Purple
      const noteGrad = ctx.createLinearGradient(-9.5, -5.5, 9.5, 5.5);
      noteGrad.addColorStop(0, '#4c1d95');
      noteGrad.addColorStop(0.3, '#7c3aed');
      noteGrad.addColorStop(0.7, '#8b5cf6');
      noteGrad.addColorStop(1, '#5b21b6');
      ctx.fillStyle = noteGrad;
      ctx.beginPath();
      ctx.roundRect(-9.5, -5.2, 19, 10.4, 0.8);
      ctx.fill();

      ctx.strokeStyle = '#ddd6fe';
      ctx.lineWidth = 0.5;
      ctx.strokeRect(-9.0, -4.7, 18, 9.4);

      // Watermark field
      ctx.fillStyle = 'rgba(245, 243, 255, 0.35)';
      ctx.beginPath();
      ctx.ellipse(-6.0, 0, 2.4, 4.0, 0, 0, Math.PI * 2);
      ctx.fill();

      // Tall sailing ship "Sedov" mast silhouette
      ctx.strokeStyle = '#f5f3ff';
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.moveTo(1.0, 3.0); ctx.lineTo(1.0, -3.2);
      ctx.moveTo(-1.0, -1.5); ctx.lineTo(3.0, -1.5);
      ctx.moveTo(-0.5, 0.5); ctx.lineTo(2.5, 0.5);
      ctx.stroke();

      // "500" numeral
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 3.6px monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText('500', 8.2, 2.8);

      drawGlossBand(ctx, -7, -4.5, 2.0, 9.4, 0.18);
      return true;
    }

    // 200 Rubles Banknote (Севастополь, 200 ₽)
    case 'cash_200': {
      drawShadow(ctx, 10, 3.5, 9, 0.28);

      // Olive-Green
      const noteGrad = ctx.createLinearGradient(-9.5, -5.5, 9.5, 5.5);
      noteGrad.addColorStop(0, '#365314');
      noteGrad.addColorStop(0.3, '#65a30d');
      noteGrad.addColorStop(0.7, '#84cc16');
      noteGrad.addColorStop(1, '#4d7c0f');
      ctx.fillStyle = noteGrad;
      ctx.beginPath();
      ctx.roundRect(-9.5, -5.2, 19, 10.4, 0.8);
      ctx.fill();

      ctx.strokeStyle = '#d9f99d';
      ctx.lineWidth = 0.5;
      ctx.strokeRect(-9.0, -4.7, 18, 9.4);

      // Sunken Ships column monument
      ctx.fillStyle = '#f7fee7';
      ctx.fillRect(0.5, -3.0, 1.4, 6.0);

      // "200" numeral
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 3.6px monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText('200', 8.2, 2.8);

      drawGlossBand(ctx, -7, -4.5, 2.0, 9.4, 0.18);
      return true;
    }

    // 100 Rubles Banknote (Москва, 100 ₽)
    case 'cash_100': {
      drawShadow(ctx, 10, 3.5, 9, 0.28);

      // Moscow Ochre / Brown-Gold
      const noteGrad = ctx.createLinearGradient(-9.5, -5.5, 9.5, 5.5);
      noteGrad.addColorStop(0, '#78350f');
      noteGrad.addColorStop(0.3, '#b45309');
      noteGrad.addColorStop(0.7, '#d97706');
      noteGrad.addColorStop(1, '#92400e');
      ctx.fillStyle = noteGrad;
      ctx.beginPath();
      ctx.roundRect(-9.5, -5.2, 19, 10.4, 0.8);
      ctx.fill();

      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 0.5;
      ctx.strokeRect(-9.0, -4.7, 18, 9.4);

      // Bolshoi Theatre Quadriga columns
      ctx.fillStyle = '#451a03';
      ctx.fillRect(-1.5, -1.0, 4.5, 4.0);
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(-1.0, -2.5, 3.5, 1.2);

      // "100" numeral
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 3.6px monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText('100', 8.2, 2.8);

      drawGlossBand(ctx, -7, -4.5, 2.0, 9.4, 0.18);
      return true;
    }

    // 50 Rubles Banknote (Санкт-Петербург, 50 ₽)
    case 'cash_50': {
      drawShadow(ctx, 10, 3.5, 9, 0.28);

      // Saint Petersburg Slate Blue
      const noteGrad = ctx.createLinearGradient(-9.5, -5.5, 9.5, 5.5);
      noteGrad.addColorStop(0, '#1e293b');
      noteGrad.addColorStop(0.3, '#475569');
      noteGrad.addColorStop(0.7, '#64748b');
      noteGrad.addColorStop(1, '#334155');
      ctx.fillStyle = noteGrad;
      ctx.beginPath();
      ctx.roundRect(-9.5, -5.2, 19, 10.4, 0.8);
      ctx.fill();

      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 0.5;
      ctx.strokeRect(-9.0, -4.7, 18, 9.4);

      // Rostral Column silhouette
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, -3.0, 1.8, 6.0);

      // "50" numeral
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 3.6px monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText('50', 8.2, 2.8);

      drawGlossBand(ctx, -7, -4.5, 2.0, 9.4, 0.18);
      return true;
    }

    // 10 Rubles Banknote or Generic Cash (Красноярск, 10 ₽ / Пачка купюр)
    case 'cash_10':
    case 'cash': {
      drawShadow(ctx, 10, 3.5, 9, 0.28);

      // Krasnoyarsk Dark Olive / Green-Yellow
      const noteGrad = ctx.createLinearGradient(-9.5, -5.5, 9.5, 5.5);
      noteGrad.addColorStop(0, '#1c1917');
      noteGrad.addColorStop(0.3, '#44403c');
      noteGrad.addColorStop(0.7, '#57534e');
      noteGrad.addColorStop(1, '#292524');
      ctx.fillStyle = noteGrad;
      ctx.beginPath();
      ctx.roundRect(-9.5, -5.2, 19, 10.4, 0.8);
      ctx.fill();

      ctx.strokeStyle = '#a8a29e';
      ctx.lineWidth = 0.5;
      ctx.strokeRect(-9.0, -4.7, 18, 9.4);

      // Chapel dome
      ctx.fillStyle = '#e7e5e4';
      ctx.fillRect(0, -2.5, 2.0, 5.0);

      // "10" numeral
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 3.6px monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText('10', 8.2, 2.8);

      drawGlossBand(ctx, -7, -4.5, 2.0, 9.4, 0.18);
      return true;
    }

    // 10 Rubles Coin (Монета 10 ₽, латунная сталь)
    case 'coin_10': {
      drawShadow(ctx, 8, 8, 7.5, 0.28);

      // Brass outer rim
      const coinGrad = ctx.createRadialGradient(-2, -2, 1, 0, 0, 8);
      coinGrad.addColorStop(0, '#fef08a');
      coinGrad.addColorStop(0.4, '#eab308');
      coinGrad.addColorStop(0.8, '#ca8a04');
      coinGrad.addColorStop(1, '#78350f');
      ctx.fillStyle = coinGrad;
      ctx.beginPath();
      ctx.arc(0, 0, 7.8, 0, Math.PI * 2);
      ctx.fill();

      // Milled edge outer ring
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 0.6;
      ctx.stroke();

      // Inner relief disk
      ctx.fillStyle = '#ca8a04';
      ctx.beginPath();
      ctx.arc(0, 0, 6.4, 0, Math.PI * 2);
      ctx.fill();

      // Laurel / oak branch relief on sides
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.arc(-4.0, 0, 2.2, -Math.PI * 0.4, Math.PI * 0.4);
      ctx.arc(4.0, 0, 2.2, Math.PI * 0.6, Math.PI * 1.4);
      ctx.stroke();

      // Relief embossed "10"
      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 4.8px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('10', 0, -1.2);

      // "РУБ" inscription below
      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 1.8px sans-serif';
      ctx.fillText('РУБ', 0, 3.2);

      drawGlossBand(ctx, -4.5, -4.5, 2.0, 8.0, 0.25);
      return true;
    }

    // 5 Rubles Coin (Монета 5 ₽, мельхиор/никель)
    case 'coin_5': {
      drawShadow(ctx, 8, 8, 7.5, 0.25);

      const coinGrad = ctx.createRadialGradient(-2, -2, 1, 0, 0, 7.8);
      coinGrad.addColorStop(0, '#ffffff');
      coinGrad.addColorStop(0.4, '#e2e8f0');
      coinGrad.addColorStop(0.8, '#94a3b8');
      coinGrad.addColorStop(1, '#475569');
      ctx.fillStyle = coinGrad;
      ctx.beginPath();
      ctx.arc(0, 0, 7.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 0.6;
      ctx.stroke();

      // Stylized plant tendril on right
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(3.5, 4.5);
      ctx.quadraticCurveTo(5.2, 0, 3.8, -4.0);
      ctx.stroke();

      // Relief embossed "5"
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 5.2px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('5', -1.0, -1.0);

      // "РУБ" text
      ctx.fillStyle = '#cbd5e1';
      ctx.font = 'bold 1.7px sans-serif';
      ctx.fillText('РУБ', -0.8, 3.2);

      drawGlossBand(ctx, -4.5, -4.5, 2.0, 8.0, 0.25);
      return true;
    }

    // 2 Rubles Coin (Монета 2 ₽, никель)
    case 'coin_2': {
      drawShadow(ctx, 7.5, 7.5, 7.0, 0.25);

      const coinGrad = ctx.createRadialGradient(-2, -2, 1, 0, 0, 7.2);
      coinGrad.addColorStop(0, '#ffffff');
      coinGrad.addColorStop(0.4, '#e2e8f0');
      coinGrad.addColorStop(0.8, '#94a3b8');
      coinGrad.addColorStop(1, '#475569');
      ctx.fillStyle = coinGrad;
      ctx.beginPath();
      ctx.arc(0, 0, 7.0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 0.5;
      ctx.stroke();

      // Relief embossed "2"
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 5.0px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('2', -0.8, -1.0);

      ctx.fillStyle = '#cbd5e1';
      ctx.font = 'bold 1.6px sans-serif';
      ctx.fillText('РУБ', -0.6, 3.0);

      drawGlossBand(ctx, -4.0, -4.0, 1.8, 7.0, 0.25);
      return true;
    }

    // 1 Ruble Coin (Монета 1 ₽, никель)
    case 'coin_1': {
      drawShadow(ctx, 7, 7, 6.5, 0.25);

      const coinGrad = ctx.createRadialGradient(-2, -2, 1, 0, 0, 6.5);
      coinGrad.addColorStop(0, '#ffffff');
      coinGrad.addColorStop(0.4, '#e2e8f0');
      coinGrad.addColorStop(0.8, '#94a3b8');
      coinGrad.addColorStop(1, '#475569');
      ctx.fillStyle = coinGrad;
      ctx.beginPath();
      ctx.arc(0, 0, 6.4, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 0.5;
      ctx.stroke();

      // Relief embossed "1"
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 4.6px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('1', -0.8, -0.8);

      ctx.fillStyle = '#cbd5e1';
      ctx.font = 'bold 1.5px sans-serif';
      ctx.fillText('РУБ', -0.6, 2.8);

      drawGlossBand(ctx, -3.8, -3.8, 1.8, 6.5, 0.25);
      return true;
    }

    // ==========================================
    // === 1. VALUABLES (ЦЕННОСТИ) ===
    // ==========================================

    // Gold Wristwatch Slava (Золотые наручные часы «Слава»)
    case 'valuable_gold_watch': {
      drawShadow(ctx, 7, 8, 7, 0.28);

      // Leather strap top & bottom
      ctx.fillStyle = '#78350f';
      ctx.beginPath();
      ctx.roundRect(-3, -11, 6, 22, 1);
      ctx.fill();

      // Stitching on leather strap
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 0.5;
      ctx.setLineDash([1, 1]);
      ctx.strokeRect(-2.5, -10.5, 5, 21);
      ctx.setLineDash([]);

      // Gold watch case (circular)
      const goldGrad = ctx.createLinearGradient(-7, -7, 7, 7);
      goldGrad.addColorStop(0, '#fef08a');
      goldGrad.addColorStop(0.3, '#eab308');
      goldGrad.addColorStop(0.7, '#ca8a04');
      goldGrad.addColorStop(1, '#854d0e');
      ctx.fillStyle = goldGrad;
      ctx.beginPath();
      ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
      ctx.fill();

      // Crown winder knob on right
      ctx.fillStyle = '#eab308';
      ctx.fillRect(7.2, -1.5, 1.2, 3);

      // Dial face (cream white enamel)
      ctx.fillStyle = '#fef8ee';
      ctx.beginPath();
      ctx.arc(0, 0, 5.8, 0, Math.PI * 2);
      ctx.fill();

      // Gold hour tick marks (12, 3, 6, 9)
      ctx.fillStyle = '#a16207';
      ctx.fillRect(-0.4, -5.2, 0.8, 1.2); // 12
      ctx.fillRect(-0.4, 4.0, 0.8, 1.2);  // 6
      ctx.fillRect(4.0, -0.4, 1.2, 0.8);  // 3
      ctx.fillRect(-5.2, -0.4, 1.2, 0.8); // 9

      // Black steel watch hands
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -3.8); // Minute hand
      ctx.moveTo(0, 0);
      ctx.lineTo(2.5, -0.8); // Hour hand
      ctx.stroke();

      // Center gold dot
      ctx.fillStyle = '#ca8a04';
      ctx.beginPath();
      ctx.arc(0, 0, 0.8, 0, Math.PI * 2);
      ctx.fill();

      // Glass shine
      drawGlossBand(ctx, -4, -4, 3, 8, 0.25);
      return true;
    }

    // Antique Silver Pocket Watch (Карманные серебряные часы)
    case 'valuable_silver_pocket_watch': {
      drawShadow(ctx, 8, 9, 8, 0.3);

      // Top crown ring / loop
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, -9, 2.5, 0, Math.PI * 2);
      ctx.stroke();

      // Top winder stem
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(-1, -7.5, 2, 1.8);

      // Pocket watch silver casing
      const silvGrad = ctx.createRadialGradient(-2, -2, 1, 0, 0, 8.5);
      silvGrad.addColorStop(0, '#ffffff');
      silvGrad.addColorStop(0.5, '#cbd5e1');
      silvGrad.addColorStop(0.85, '#94a3b8');
      silvGrad.addColorStop(1, '#475569');
      ctx.fillStyle = silvGrad;
      ctx.beginPath();
      ctx.arc(0, 0, 8.2, 0, Math.PI * 2);
      ctx.fill();

      // Inner silver bezel
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.arc(0, 0, 6.8, 0, Math.PI * 2);
      ctx.stroke();

      // Cream vintage dial face
      ctx.fillStyle = '#fffbeb';
      ctx.beginPath();
      ctx.arc(0, 0, 6.2, 0, Math.PI * 2);
      ctx.fill();

      // Blued steel hands
      ctx.strokeStyle = '#1e3a8a';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-1.8, -4.2);
      ctx.moveTo(0, 0);
      ctx.lineTo(3.2, 1.2);
      ctx.stroke();

      // Roman tick marks
      ctx.fillStyle = '#334155';
      for (let i = 0; i < 12; i++) {
        const ang = (i * Math.PI) / 6;
        const tx = Math.sin(ang) * 5.0;
        const ty = -Math.cos(ang) * 5.0;
        ctx.beginPath();
        ctx.arc(tx, ty, 0.4, 0, Math.PI * 2);
        ctx.fill();
      }

      drawGlossBand(ctx, -5, -4, 3, 9, 0.22);
      return true;
    }

    // Gold Ring with Diamond (Золотое кольцо с бриллиантом)
    case 'valuable_diamond_ring': {
      drawShadow(ctx, 6, 7, 6, 0.25);

      // Gold ring band (torus shape from top-angled perspective)
      ctx.strokeStyle = '#eab308';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(0, 1.5, 6.2, 5.0, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Specular highlight on band
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.ellipse(-2, 0.5, 4.5, 3.5, 0, Math.PI * 0.8, Math.PI * 1.5);
      ctx.stroke();

      // Crown setting (4 gold prongs)
      ctx.fillStyle = '#ca8a04';
      ctx.fillRect(-2.2, -5.5, 1.0, 2.5);
      ctx.fillRect(1.2, -5.5, 1.0, 2.5);

      // Brilliant Cut Diamond Gem
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.moveTo(0, -8.5); // top apex
      ctx.lineTo(3.2, -5.2);
      ctx.lineTo(2.0, -3.2);
      ctx.lineTo(0, -2.5); // bottom point
      ctx.lineTo(-2.0, -3.2);
      ctx.lineTo(-3.2, -5.2);
      ctx.closePath();
      ctx.fill();

      // Facet reflection lines
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(0, -8.5);
      ctx.lineTo(0, -2.5);
      ctx.moveTo(-3.2, -5.2);
      ctx.lineTo(3.2, -5.2);
      ctx.stroke();

      // Diamond sparkle star highlight
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-1.0, -6.5, 0.8, 0, Math.PI * 2);
      ctx.fill();
      return true;
    }

    // Heavy Gold Chain (Массивная золотая цепочка)
    case 'valuable_gold_chain': {
      drawShadow(ctx, 8, 9, 7, 0.28);

      // Gold chain loop links
      const goldGrad = ctx.createLinearGradient(-8, -8, 8, 8);
      goldGrad.addColorStop(0, '#fef08a');
      goldGrad.addColorStop(0.5, '#eab308');
      goldGrad.addColorStop(1, '#a16207');

      ctx.strokeStyle = goldGrad;
      ctx.lineWidth = 1.8;

      // Draw oval chain loop
      ctx.beginPath();
      ctx.ellipse(0, 0, 7.5, 8.5, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Chain link bumps texture
      ctx.fillStyle = '#fef08a';
      for (let i = 0; i < 10; i++) {
        const ang = (i * Math.PI) / 5;
        const lx = Math.sin(ang) * 7.5;
        const ly = Math.cos(ang) * 8.5;
        ctx.beginPath();
        ctx.arc(lx, ly, 1.0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Gold lobster clasp at top
      ctx.fillStyle = '#ca8a04';
      ctx.fillRect(-2, -9, 4, 2.2);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(-1, -8.6, 2, 1);
      return true;
    }

    // Baltic Amber Pendant (Балтийский янтарный кулон)
    case 'valuable_amber_pendant': {
      drawShadow(ctx, 6, 8, 7, 0.28);

      // Silver loop at top
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, -8.5, 2.0, 0, Math.PI * 2);
      ctx.stroke();

      // Silver bezel cap frame
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.roundRect(-3.5, -7, 7, 3, 1);
      ctx.fill();

      // Amber gemstone body (teardrop)
      const amberGrad = ctx.createRadialGradient(-1, -2, 1, 0, 0, 7);
      amberGrad.addColorStop(0, '#fef08a');
      amberGrad.addColorStop(0.3, '#fbbf24');
      amberGrad.addColorStop(0.7, '#d97706');
      amberGrad.addColorStop(1, '#78350f');
      ctx.fillStyle = amberGrad;

      ctx.beginPath();
      ctx.moveTo(0, -5.5);
      ctx.bezierCurveTo(5.5, -2, 6.0, 4, 0, 8.0);
      ctx.bezierCurveTo(-6.0, 4, -5.5, -2, 0, -5.5);
      ctx.closePath();
      ctx.fill();

      // Internal amber inclusion bubbles / flakes
      ctx.fillStyle = 'rgba(120, 53, 15, 0.6)';
      ctx.beginPath();
      ctx.arc(-1.5, 1, 1.2, 0, Math.PI * 2);
      ctx.arc(1.8, 3, 0.8, 0, Math.PI * 2);
      ctx.fill();

      // Glossy surface glare
      drawGlossBand(ctx, -2.5, -2, 2, 6, 0.35);
      return true;
    }

    // Imperial Silver Coin (Старинная серебряная монета 1913г)
    case 'valuable_antique_coin': {
      drawShadow(ctx, 7, 7, 6.5, 0.25);

      // Coin reeding outer circle
      ctx.fillStyle = '#64748b';
      ctx.beginPath();
      ctx.arc(0, 0, 7.8, 0, Math.PI * 2);
      ctx.fill();

      // Milled edge notches
      ctx.fillStyle = '#334155';
      for (let i = 0; i < 20; i++) {
        const ang = (i * Math.PI) / 10;
        ctx.fillRect(Math.sin(ang) * 7.2 - 0.3, Math.cos(ang) * 7.2 - 0.3, 0.6, 0.6);
      }

      // Silver coin face patina gradient
      const coinGrad = ctx.createRadialGradient(-2, -2, 1, 0, 0, 7);
      coinGrad.addColorStop(0, '#ffffff');
      coinGrad.addColorStop(0.6, '#cbd5e1');
      coinGrad.addColorStop(1, '#64748b');
      ctx.fillStyle = coinGrad;
      ctx.beginPath();
      ctx.arc(0, 0, 7.0, 0, Math.PI * 2);
      ctx.fill();

      // Relief inner ring
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.arc(0, 0, 5.8, 0, Math.PI * 2);
      ctx.stroke();

      // Double-headed eagle heraldic crest in center
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      // Eagle wings
      ctx.moveTo(-3.5, -1.5);
      ctx.lineTo(0, -3.5);
      ctx.lineTo(3.5, -1.5);
      ctx.lineTo(2.0, 1.5);
      ctx.lineTo(0, 2.5);
      ctx.lineTo(-2.0, 1.5);
      ctx.closePath();
      ctx.fill();

      // Year text "1913"
      ctx.fillStyle = '#334155';
      ctx.font = 'bold 1.8px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('1913', 0, 4.8);
      return true;
    }

    // Gold Earrings with Rubies (Золотые серьги с рубинами)
    case 'valuable_ruby_earrings': {
      drawShadow(ctx, 8, 8, 7, 0.28);

      // Draw twin earrings (Left and Right)
      const offsets = [-3.5, 3.5];
      for (const ox of offsets) {
        // Gold french hook
        ctx.strokeStyle = '#eab308';
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.arc(ox, -7, 1.8, Math.PI, Math.PI * 2.2);
        ctx.lineTo(ox, -3);
        ctx.stroke();

        // Gold cap setting
        ctx.fillStyle = '#ca8a04';
        ctx.beginPath();
        ctx.arc(ox, -2.5, 1.5, 0, Math.PI * 2);
        ctx.fill();

        // Ruby drop gemstone
        const rubyGrad = ctx.createRadialGradient(ox - 0.5, 0, 0.5, ox, 1, 4);
        rubyGrad.addColorStop(0, '#f87171');
        rubyGrad.addColorStop(0.4, '#dc2626');
        rubyGrad.addColorStop(0.85, '#991b1b');
        rubyGrad.addColorStop(1, '#450a0a');
        ctx.fillStyle = rubyGrad;

        ctx.beginPath();
        ctx.ellipse(ox, 1.5, 2.2, 3.8, 0, 0, Math.PI * 2);
        ctx.fill();

        // Gem specular shine
        ctx.fillStyle = '#fef2f2';
        ctx.beginPath();
        ctx.arc(ox - 0.8, -0.5, 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
      return true;
    }

    // Engraved Silver Cigarette Case (Серебряный гравированный портсигар)
    case 'valuable_silver_cigarette_case': {
      drawShadow(ctx, 9, 10, 8, 0.32);

      // Silver body with metallic gradient
      const silvGrad = ctx.createLinearGradient(-8, -9, 8, 9);
      silvGrad.addColorStop(0, '#f8fafc');
      silvGrad.addColorStop(0.4, '#cbd5e1');
      silvGrad.addColorStop(0.8, '#94a3b8');
      silvGrad.addColorStop(1, '#475569');
      ctx.fillStyle = silvGrad;

      ctx.beginPath();
      ctx.roundRect(-8, -9, 16, 18, 3);
      ctx.fill();

      // Outer bezel edge
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(-7.5, -8.5, 15, 17);

      // Diagonal engraved stripe texture
      ctx.strokeStyle = 'rgba(71, 85, 105, 0.35)';
      ctx.lineWidth = 0.6;
      for (let x = -6; x <= 6; x += 2.5) {
        ctx.beginPath();
        ctx.moveTo(x, -7.5);
        ctx.lineTo(x + 3, 7.5);
        ctx.stroke();
      }

      // Center coat-of-arms oval medallion
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.ellipse(0, 0, 3.2, 4.0, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 0.5;
      ctx.stroke();

      // Push button latch on right edge
      ctx.fillStyle = '#dc2626'; // ruby push button
      ctx.fillRect(8.0, -1.5, 1.2, 3.0);
      return true;
    }

    // Souvenir Imperial Egg Replica (Яйцо в стиле Фаберже)
    case 'valuable_faberge_egg_replica': {
      drawShadow(ctx, 7, 9, 8, 0.35);

      // Gold tripod claw pedestal base
      ctx.fillStyle = '#eab308';
      ctx.beginPath();
      ctx.moveTo(-5, 9);
      ctx.lineTo(0, 5);
      ctx.lineTo(5, 9);
      ctx.lineTo(3, 5);
      ctx.lineTo(-3, 5);
      ctx.closePath();
      ctx.fill();

      // Imperial Blue Enamel Egg Body
      const enamelGrad = ctx.createRadialGradient(-2, -3, 1, 0, -1, 7.5);
      enamelGrad.addColorStop(0, '#60a5fa');
      enamelGrad.addColorStop(0.35, '#1d4ed8');
      enamelGrad.addColorStop(0.8, '#1e3a8a');
      enamelGrad.addColorStop(1, '#0f172a');
      ctx.fillStyle = enamelGrad;

      ctx.beginPath();
      ctx.ellipse(0, -1, 6.2, 8.2, 0, 0, Math.PI * 2);
      ctx.fill();

      // Gold Filigree Lattice Grid
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 0.8;

      ctx.beginPath();
      // Diagonal grid lines
      ctx.moveTo(-5, -6); ctx.lineTo(5, 4);
      ctx.moveTo(-5, 2);  ctx.lineTo(3, -6);
      ctx.moveTo(-5, -2); ctx.lineTo(5, 2);
      ctx.moveTo(-3, 4);  ctx.lineTo(5, -4);
      ctx.stroke();

      // Tiny pearl/diamond crystal nodes on lattice intersections
      ctx.fillStyle = '#ffffff';
      const nodes = [{x: 0, y: -1}, {x: -2.5, y: -3.5}, {x: 2.5, y: 1.5}, {x: -2.5, y: 1.5}, {x: 2.5, y: -3.5}];
      for (const n of nodes) {
        ctx.beginPath();
        ctx.arc(n.x, n.y, 0.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // Top gold imperial eagle crown
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(0, -9.2, 1.2, 0, Math.PI * 2);
      ctx.fill();
      return true;
    }

    // Small Gold Bullion Bar 50g (Слиток золота 50г)
    case 'valuable_gold_bar_small': {
      drawShadow(ctx, 8, 9, 8, 0.3);

      // Gold Bar metallic gradient
      const barGrad = ctx.createLinearGradient(-7, -8, 7, 8);
      barGrad.addColorStop(0, '#fef08a');
      barGrad.addColorStop(0.3, '#eab308');
      barGrad.addColorStop(0.7, '#ca8a04');
      barGrad.addColorStop(1, '#78350f');
      ctx.fillStyle = barGrad;

      // Bevelled ingot shape
      ctx.beginPath();
      ctx.roundRect(-7, -9, 14, 18, 2);
      ctx.fill();

      // Inner bevel stamped facet
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.roundRect(-5.5, -7.5, 11, 15, 1);
      ctx.fill();

      ctx.fillStyle = '#ca8a04';
      ctx.beginPath();
      ctx.roundRect(-5.0, -7.0, 10, 14, 1);
      ctx.fill();

      // Refinery Stamped markings
      ctx.fillStyle = '#78350f';
      ctx.font = 'bold 1.8px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('999.9', 0, -3.5);
      ctx.fillText('GOLD', 0, -0.5);
      ctx.fillText('50g', 0, 2.5);

      // Serial bar code stamp
      ctx.fillRect(-3, 4.5, 6, 0.8);
      return true;
    }

    // Silver Bullion Bar 100g (Слиток серебра 100г)
    case 'valuable_silver_bar_100g': {
      drawShadow(ctx, 9, 10, 8, 0.32);

      // Silver Ingot gradient
      const barGrad = ctx.createLinearGradient(-8, -9, 8, 9);
      barGrad.addColorStop(0, '#ffffff');
      barGrad.addColorStop(0.35, '#cbd5e1');
      barGrad.addColorStop(0.7, '#94a3b8');
      barGrad.addColorStop(1, '#475569');
      ctx.fillStyle = barGrad;

      ctx.beginPath();
      ctx.roundRect(-8, -10, 16, 20, 2);
      ctx.fill();

      // Inner bevel face
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.roundRect(-6.5, -8.5, 13, 17, 1);
      ctx.fill();

      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.roundRect(-6.0, -8.0, 12, 16, 1);
      ctx.fill();

      // Stamped markings
      ctx.fillStyle = '#334155';
      ctx.font = 'bold 1.8px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SILVER', 0, -4.5);
      ctx.fillText('999', 0, -1.5);
      ctx.fillText('100g', 0, 1.5);

      // Protective plastic capsule outline
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(-8.5, -10.5, 17, 21);
      return true;
    }

    // Carved Jade Dragon Statuette (Нефритовая резная статуэтка)
    case 'valuable_jade_figurine': {
      drawShadow(ctx, 8, 9, 8, 0.35);

      // Dark wooden base stand
      ctx.fillStyle = '#451a03';
      ctx.beginPath();
      ctx.roundRect(-7, 5, 14, 4, 1);
      ctx.fill();

      // Translucent Jade Dragon / Lion figurine
      const jadeGrad = ctx.createRadialGradient(-2, -3, 1, 0, 0, 8);
      jadeGrad.addColorStop(0, '#86efac');
      jadeGrad.addColorStop(0.3, '#22c55e');
      jadeGrad.addColorStop(0.7, '#15803d');
      jadeGrad.addColorStop(1, '#064e3b');
      ctx.fillStyle = jadeGrad;

      // Stylized dragon silhouette
      ctx.beginPath();
      ctx.moveTo(-5, 5);
      ctx.bezierCurveTo(-6, 0, -4, -6, -1, -8);
      ctx.bezierCurveTo(2, -10, 6, -6, 5, -2);
      ctx.bezierCurveTo(4, 1, 6, 3, 5, 5);
      ctx.closePath();
      ctx.fill();

      // Jade carved scale highlights
      ctx.strokeStyle = '#bbf7d0';
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.arc(-1, -3, 1.8, 0, Math.PI);
      ctx.arc(1.5, -1, 1.8, 0, Math.PI);
      ctx.stroke();

      drawGlossBand(ctx, -3, -6, 2, 8, 0.28);
      return true;
    }


    default:
      return false;
  }
}
