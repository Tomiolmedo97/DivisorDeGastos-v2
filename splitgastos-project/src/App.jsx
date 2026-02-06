import { useState, useEffect, useRef, useCallback, useMemo } from 'react';

// ============== CONSTANTS ==============
const CATEGORIES = [
  { id: 'food', icon: '🍽', label: 'Comida' },
  { id: 'drinks', icon: '🍺', label: 'Bebidas' },
  { id: 'transport', icon: '🚗', label: 'Transporte' },
  { id: 'lodging', icon: '🏨', label: 'Alojamiento' },
  { id: 'entertainment', icon: '🎭', label: 'Entretenimiento' },
  { id: 'shopping', icon: '🛍', label: 'Compras' },
  { id: 'services', icon: '⚡', label: 'Servicios' },
  { id: 'other', icon: '📦', label: 'Otros' },
];

const EVENT_ICONS = ['🍕','🏖','🎉','🏠','✈️','🚗','🎂','🍻','⛷','🏕','🎵','🎮','🛒','💼','🏋️','🍔'];

const COLORS = {
  bg: '#0C0C0F',
  surface: '#141418',
  surfaceHover: '#1A1A20',
  surfaceAlt: '#18181E',
  border: 'rgba(255,255,255,0.06)',
  borderHover: 'rgba(255,255,255,0.12)',
  text: '#E8E6E3',
  textSecondary: 'rgba(255,255,255,0.45)',
  textTertiary: 'rgba(255,255,255,0.25)',
  accent: '#E8735A',
  accentSoft: 'rgba(232,115,90,0.12)',
  accentBorder: 'rgba(232,115,90,0.25)',
  green: '#5CB87A',
  greenSoft: 'rgba(92,184,122,0.12)',
  red: '#E05C5C',
  redSoft: 'rgba(224,92,92,0.12)',
};

// ============== UTILITIES ==============
const formatMoney = (amount) =>
  new Intl.NumberFormat('es-AR', {
    style: 'currency', currency: 'ARS',
    minimumFractionDigits: 0, maximumFractionDigits: 0,
  }).format(amount);

const parseAmount = (str) => parseFloat(str.replace(/\./g, '').replace(',', '.')) || 0;

const formatInput = (value) => {
  const num = value.replace(/[^\d]/g, '');
  return num ? parseInt(num).toLocaleString('es-AR') : '';
};

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

const relativeDate = (iso) => {
  const d = new Date(iso);
  const now = new Date();
  const diffMs = now - d;
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'Ahora';
  if (diffMin < 60) return `Hace ${diffMin}m`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `Hace ${diffH}h`;
  const diffD = Math.floor(diffH / 24);
  if (diffD < 7) return `Hace ${diffD}d`;
  return d.toLocaleDateString('es-AR', { day: 'numeric', month: 'short' });
};

const createBlankEvent = () => ({
  id: uid(),
  icon: EVENT_ICONS[Math.floor(Math.random() * EVENT_ICONS.length)],
  eventName: '',
  participants: [],
  expenses: [],
  settled: {},
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
});

// ============== CALCULATIONS ==============
const calculateSplits = (participants, expenses) => {
  if (participants.length < 2 || expenses.length === 0) return null;

  const balances = {};
  const personDetails = {};
  participants.forEach(p => {
    balances[p.id] = { paid: 0, owes: 0, name: p.name, paymentInfo: p.paymentInfo };
    personDetails[p.id] = { name: p.name, paidItems: [], consumedItems: [], totalPaid: 0, totalConsumed: 0 };
  });

  let totalSpent = 0;
  const categoryTotals = {};

  expenses.forEach(expense => {
    const payer = expense.paidBy;
    const sharedBy = expense.sharedBy.length > 0 ? expense.sharedBy : participants.map(p => p.id);
    const splitAmount = expense.amount / sharedBy.length;
    totalSpent += expense.amount;

    const cat = expense.category || 'other';
    categoryTotals[cat] = (categoryTotals[cat] || 0) + expense.amount;

    if (balances[payer]) {
      balances[payer].paid += expense.amount;
      personDetails[payer].paidItems.push({
        description: expense.description, amount: expense.amount,
        category: expense.category, sharedCount: sharedBy.length,
      });
      personDetails[payer].totalPaid += expense.amount;
    }

    sharedBy.forEach(pid => {
      if (balances[pid]) {
        balances[pid].owes += splitAmount;
        personDetails[pid].consumedItems.push({
          description: expense.description, totalAmount: expense.amount,
          myShare: splitAmount, category: expense.category,
          sharedCount: sharedBy.length, paidById: payer,
        });
        personDetails[pid].totalConsumed += splitAmount;
      }
    });
  });

  const balanceArray = Object.entries(balances).map(([id, data]) => ({
    id, name: data.name, paymentInfo: data.paymentInfo,
    paid: data.paid, owes: data.owes, balance: data.paid - data.owes,
  }));

  const debtors = balanceArray.filter(p => p.balance < -0.01).map(p => ({ ...p, remaining: Math.abs(p.balance) }));
  const creditors = balanceArray.filter(p => p.balance > 0.01).map(p => ({ ...p, remaining: p.balance }));
  const transactions = [];

  debtors.sort((a, b) => b.remaining - a.remaining);
  creditors.sort((a, b) => b.remaining - a.remaining);

  debtors.forEach(debtor => {
    creditors.forEach(creditor => {
      if (debtor.remaining > 0.01 && creditor.remaining > 0.01) {
        const amount = Math.min(debtor.remaining, creditor.remaining);
        if (amount > 0.01) {
          transactions.push({
            from: debtor.name, fromId: debtor.id,
            to: creditor.name, toId: creditor.id,
            toPaymentInfo: creditor.paymentInfo,
            amount: Math.round(amount),
          });
          debtor.remaining -= amount;
          creditor.remaining -= amount;
        }
      }
    });
  });

  return { totalSpent, balances: balanceArray, transactions, categoryTotals, personDetails };
};

// ============== SHARE TEXT ==============
const generateShareText = (participants, expenses, results, eventName) => {
  const date = new Date().toLocaleDateString('es-AR');
  let text = `💰 *${eventName || 'División de gastos'}*\n📅 ${date}\n\n`;
  text += `📋 *Gastos:*\n`;
  expenses.forEach(exp => {
    const cat = CATEGORIES.find(c => c.id === exp.category);
    const payer = participants.find(p => p.id === exp.paidBy);
    text += `${cat?.icon || '•'} ${exp.description}: ${formatMoney(exp.amount)} (pagó ${payer?.name || '?'})\n`;
  });
  text += `\n💵 *Total:* ${formatMoney(results.totalSpent)}\n`;
  text += `👥 *Promedio:* ${formatMoney(results.totalSpent / participants.length)}\n\n`;
  if (results.transactions.length > 0) {
    text += `💸 *Movimientos:*\n`;
    results.transactions.forEach(t => {
      text += `→ ${t.from} → ${t.to}: ${formatMoney(t.amount)}`;
      if (t.toPaymentInfo) text += ` (${t.toPaymentInfo})`;
      text += `\n`;
    });
  } else {
    text += `✅ ¡Todo equilibrado!\n`;
  }
  return text;
};

// ============== VISUAL SUMMARY IMAGE ==============
const roundRect = (ctx, x, y, w, h, r) => {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
};

const generateSummaryImage = (participants, expenses, results, eventName, eventIcon) => {
  const W = 1080;
  const txCount = results.transactions.length;
  const balCount = results.balances.length;
  const H = 620 + Math.max(txCount, 1) * 80 + balCount * 52 + 120;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Background
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, '#0C0C0F');
  bgGrad.addColorStop(0.5, '#12121A');
  bgGrad.addColorStop(1, '#0C0C0F');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Grid pattern
  ctx.strokeStyle = 'rgba(255,255,255,0.015)';
  ctx.lineWidth = 1;
  for (let x = 0; x < W; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  for (let y = 0; y < H; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

  // Accent glow
  const glowGrad = ctx.createRadialGradient(W / 2, 0, 0, W / 2, 0, 500);
  glowGrad.addColorStop(0, 'rgba(232,115,90,0.08)');
  glowGrad.addColorStop(1, 'transparent');
  ctx.fillStyle = glowGrad;
  ctx.fillRect(0, 0, W, 500);

  let y = 70;

  // Icon
  ctx.font = '52px serif';
  ctx.textAlign = 'center';
  ctx.fillText(eventIcon || '💰', W / 2, y);
  y += 50;

  // Title
  ctx.font = 'bold 40px -apple-system, sans-serif';
  ctx.fillStyle = '#E8E6E3';
  const title = eventName || 'División de gastos';
  ctx.fillText(title.length > 30 ? title.slice(0, 28) + '...' : title, W / 2, y);
  y += 28;

  // Date
  ctx.font = '18px -apple-system, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  ctx.fillText(new Date().toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), W / 2, y);
  y += 20;

  // Divider
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.beginPath(); ctx.moveTo(100, y); ctx.lineTo(W - 100, y); ctx.stroke();
  y += 40;

  // Summary boxes
  const boxW = 280, boxH = 100, boxGap = 40;
  const boxStartX = (W - boxW * 2 - boxGap) / 2;

  const drawBox = (x, yy, label, value, color, bgColor) => {
    ctx.fillStyle = bgColor;
    roundRect(ctx, x, yy, boxW, boxH, 16); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
    roundRect(ctx, x, yy, boxW, boxH, 16); ctx.stroke();
    ctx.font = '13px -apple-system, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.textAlign = 'center';
    ctx.fillText(label.toUpperCase(), x + boxW / 2, yy + 38);
    ctx.font = 'bold 30px -apple-system, sans-serif';
    ctx.fillStyle = color;
    ctx.fillText(value, x + boxW / 2, yy + 72);
  };

  drawBox(boxStartX, y, 'TOTAL', formatMoney(results.totalSpent), '#E8E6E3', 'rgba(255,255,255,0.03)');
  drawBox(boxStartX + boxW + boxGap, y, 'PROMEDIO', formatMoney(results.totalSpent / participants.length), '#E8735A', 'rgba(232,115,90,0.08)');
  y += boxH + 50;

  // Balances
  ctx.font = 'bold 22px -apple-system, sans-serif';
  ctx.fillStyle = '#E8E6E3';
  ctx.textAlign = 'left';
  ctx.fillText('Balance', 80, y);
  y += 30;

  const maxBal = Math.max(...results.balances.map(b => Math.abs(b.balance)), 1);

  results.balances.forEach(b => {
    const barMaxW = 340;
    const pct = Math.abs(b.balance) / maxBal;
    const isPos = b.balance > 0.01;
    const isNeg = b.balance < -0.01;

    ctx.font = '17px -apple-system, sans-serif';
    ctx.fillStyle = '#E8E6E3';
    ctx.textAlign = 'left';
    ctx.fillText(b.name, 80, y + 4);

    ctx.font = 'bold 17px -apple-system, sans-serif';
    ctx.fillStyle = isPos ? '#5CB87A' : isNeg ? '#E05C5C' : 'rgba(255,255,255,0.3)';
    ctx.textAlign = 'right';
    ctx.fillText((isPos ? '+' : isNeg ? '-' : '') + formatMoney(Math.abs(Math.round(b.balance))), W - 80, y + 4);

    const barY = y + 14;
    ctx.fillStyle = 'rgba(255,255,255,0.03)';
    roundRect(ctx, 80, barY, barMaxW, 8, 4); ctx.fill();

    if (isPos || isNeg) {
      const barGrad = ctx.createLinearGradient(80, 0, 80 + barMaxW * pct, 0);
      if (isPos) { barGrad.addColorStop(0, 'rgba(92,184,122,0.15)'); barGrad.addColorStop(1, '#5CB87A'); }
      else { barGrad.addColorStop(0, 'rgba(224,92,92,0.15)'); barGrad.addColorStop(1, '#E05C5C'); }
      ctx.fillStyle = barGrad;
      roundRect(ctx, 80, barY, Math.max(barMaxW * pct, 6), 8, 4); ctx.fill();
    }
    y += 52;
  });

  y += 20;

  // Transactions
  if (txCount > 0) {
    ctx.font = 'bold 22px -apple-system, sans-serif';
    ctx.fillStyle = '#E8E6E3';
    ctx.textAlign = 'left';
    ctx.fillText('Movimientos', 80, y);
    y += 32;

    results.transactions.forEach(t => {
      ctx.fillStyle = 'rgba(232,115,90,0.06)';
      roundRect(ctx, 80, y - 6, W - 160, 64, 14); ctx.fill();
      ctx.strokeStyle = 'rgba(232,115,90,0.12)';
      roundRect(ctx, 80, y - 6, W - 160, 64, 14); ctx.stroke();

      ctx.font = '16px -apple-system, sans-serif';
      ctx.fillStyle = '#E8E6E3';
      ctx.textAlign = 'left';
      ctx.fillText(`${t.from}  →  ${t.to}`, 108, y + 18);

      ctx.font = 'bold 22px -apple-system, sans-serif';
      ctx.fillStyle = '#E8735A';
      ctx.textAlign = 'right';
      ctx.fillText(formatMoney(t.amount), W - 108, y + 38);

      if (t.toPaymentInfo) {
        ctx.font = '13px -apple-system, sans-serif';
        ctx.fillStyle = 'rgba(255,255,255,0.3)';
        ctx.textAlign = 'left';
        ctx.fillText('💳 ' + t.toPaymentInfo, 108, y + 44);
      }
      y += 80;
    });
  } else {
    ctx.font = '20px -apple-system, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.textAlign = 'center';
    ctx.fillText('✅ ¡Todo equilibrado!', W / 2, y + 20);
    y += 60;
  }

  // Footer
  y += 20;
  ctx.strokeStyle = 'rgba(255,255,255,0.04)';
  ctx.beginPath(); ctx.moveTo(100, y); ctx.lineTo(W - 100, y); ctx.stroke();
  y += 30;
  ctx.font = '14px -apple-system, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.textAlign = 'center';
  ctx.fillText('Generado con Dividir Gastos', W / 2, y);

  // Trim
  const finalH = y + 40;
  const trimmed = document.createElement('canvas');
  trimmed.width = W;
  trimmed.height = finalH;
  trimmed.getContext('2d').drawImage(canvas, 0, 0);
  return trimmed;
};

// ============== STYLE HELPERS ==============
const css = {
  input: {
    width: '100%', padding: '13px 16px',
    background: COLORS.surface, border: `1.5px solid ${COLORS.border}`,
    borderRadius: '10px', color: COLORS.text, fontSize: '14px',
    fontFamily: 'inherit', outline: 'none', transition: 'all 0.2s',
  },
  card: {
    background: COLORS.surface, border: `1px solid ${COLORS.border}`,
    borderRadius: '14px', padding: '20px', marginBottom: '12px',
  },
  label: {
    color: COLORS.textSecondary, fontSize: '12px', fontWeight: '500',
    letterSpacing: '0.03em', marginBottom: '8px', display: 'block',
  },
};

// ============== SMALL COMPONENTS ==============
const Fade = ({ children, delay = 0, style }) => {
  const [visible, setVisible] = useState(false);
  useEffect(() => { const t = setTimeout(() => setVisible(true), delay); return () => clearTimeout(t); }, [delay]);
  return (
    <div style={{
      opacity: visible ? 1 : 0, transform: visible ? 'translateY(0)' : 'translateY(8px)',
      transition: 'all 0.4s cubic-bezier(0.16,1,0.3,1)', ...style,
    }}>{children}</div>
  );
};

const IconBtn = ({ onClick, children, danger, style: s }) => (
  <button onClick={onClick} style={{
    width: '34px', height: '34px', display: 'flex', alignItems: 'center', justifyContent: 'center',
    background: danger ? COLORS.redSoft : 'rgba(255,255,255,0.04)',
    border: 'none', borderRadius: '9px', color: danger ? COLORS.red : COLORS.textSecondary,
    cursor: 'pointer', fontSize: '13px', transition: 'all 0.15s', flexShrink: 0, ...s,
  }}>{children}</button>
);

// ============== STORAGE ==============
const loadEvents = () => {
  try {
    const raw = localStorage.getItem('splitGastosEvents');
    if (raw) return JSON.parse(raw);
    const v2 = localStorage.getItem('splitGastosV2');
    if (v2) {
      const d = JSON.parse(v2);
      const migrated = { ...createBlankEvent(), eventName: d.eventName || '', participants: d.participants || [], expenses: d.expenses || [], settled: d.settled || {} };
      return [migrated];
    }
  } catch {}
  return [];
};

const saveEvents = (events) => localStorage.setItem('splitGastosEvents', JSON.stringify(events));

// ============== TEMPLATES ==============
const loadTemplates = () => { try { return JSON.parse(localStorage.getItem('splitGastosTemplates') || '[]'); } catch { return []; } };
const saveTemplates = (t) => localStorage.setItem('splitGastosTemplates', JSON.stringify(t));

// ============== CSV EXPORT ==============
const generateCSV = (participants, expenses, results, eventName) => {
  const esc = (v) => { const s = String(v ?? ''); return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s; };
  const lines = [];

  // Header
  lines.push(`Evento:,${esc(eventName || 'Sin nombre')}`);
  lines.push(`Fecha:,${new Date().toLocaleDateString('es-AR')}`);
  lines.push(`Total:,${results ? results.totalSpent : 0}`);
  lines.push('');

  // Expenses table
  lines.push('GASTOS');
  lines.push('Categoría,Descripción,Monto,Pagó,Dividido entre,Participantes');
  expenses.forEach(exp => {
    const cat = CATEGORIES.find(c => c.id === exp.category);
    const payer = participants.find(p => p.id === exp.paidBy);
    const shared = exp.sharedBy.length > 0 ? exp.sharedBy : participants.map(p => p.id);
    const sharedNames = shared.map(pid => participants.find(p => p.id === pid)?.name || '?').join('; ');
    lines.push([esc(cat?.label || 'Otros'), esc(exp.description), exp.amount, esc(payer?.name || '?'), shared.length, esc(sharedNames)].join(','));
  });
  lines.push('');

  // Balances
  if (results) {
    lines.push('BALANCES');
    lines.push('Persona,Pagó,Le correspondía,Balance');
    results.balances.forEach(b => {
      lines.push([esc(b.name), Math.round(b.paid), Math.round(b.owes), Math.round(b.balance)].join(','));
    });
    lines.push('');

    // Transactions
    lines.push('MOVIMIENTOS');
    lines.push('De,A,Monto,Datos de pago');
    results.transactions.forEach(t => {
      lines.push([esc(t.from), esc(t.to), t.amount, esc(t.toPaymentInfo || '')].join(','));
    });
  }

  return '\uFEFF' + lines.join('\n'); // BOM for Excel UTF-8
};

const downloadCSV = (participants, expenses, results, eventName, showToast) => {
  if (!results) return;
  const csv = generateCSV(participants, expenses, results, eventName);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.download = `${eventName || 'gastos'}-detalle.csv`;
  link.href = url;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  setTimeout(() => { document.body.removeChild(link); URL.revokeObjectURL(url); }, 100);
  showToast('CSV descargado');
};

// ============== HOME SCREEN ==============
const HomeScreen = ({ events, onOpen, onCreate, onDelete, onDuplicate }) => {
  const sorted = [...events].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  const [confirmDelete, setConfirmDelete] = useState(null);

  return (
    <div style={{ maxWidth: '480px', margin: '0 auto', padding: '0 16px 60px' }}>
      <Fade>
        <header style={{ padding: '40px 0 28px', textAlign: 'center' }}>
          <div style={{
            width: '52px', height: '52px', borderRadius: '16px',
            background: `linear-gradient(135deg, ${COLORS.accent}, #D4634A)`,
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            fontSize: '24px', marginBottom: '16px',
            boxShadow: '0 8px 24px rgba(232,115,90,0.25)',
          }}>💰</div>
          <h1 style={{ fontSize: '22px', fontWeight: '700', marginBottom: '6px' }}>Dividir Gastos</h1>
          <p style={{ color: COLORS.textTertiary, fontSize: '13px' }}>
            {events.length === 0 ? 'Creá tu primer evento' : `${events.length} evento${events.length !== 1 ? 's' : ''}`}
          </p>
        </header>
      </Fade>

      <Fade delay={80}>
        <button onClick={onCreate} style={{
          width: '100%', padding: '16px', borderRadius: '14px', border: `1.5px dashed ${COLORS.accentBorder}`,
          background: COLORS.accentSoft, color: COLORS.accent,
          fontSize: '14px', fontWeight: '600', cursor: 'pointer', fontFamily: 'inherit',
          marginBottom: '20px', transition: 'all 0.2s',
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
        }}>
          <span style={{ fontSize: '18px' }}>+</span> Nuevo evento
        </button>
      </Fade>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {sorted.map((ev, i) => {
          const res = calculateSplits(ev.participants, ev.expenses);
          const totalSettled = res ? res.transactions.filter(t => ev.settled?.[`${t.fromId}-${t.toId}`]).length : 0;
          const totalTx = res ? res.transactions.length : 0;
          const allSettled = totalTx > 0 && totalSettled === totalTx;

          return (
            <Fade key={ev.id} delay={100 + i * 40}>
              <div style={{
                ...css.card, marginBottom: 0, padding: '16px', cursor: 'pointer',
                transition: 'all 0.15s', position: 'relative',
              }} className="card-hover" onClick={() => confirmDelete !== ev.id && onOpen(ev.id)}>

                {confirmDelete === ev.id && (
                  <div style={{
                    position: 'absolute', inset: 0, borderRadius: '14px', zIndex: 2,
                    background: 'rgba(12,12,15,0.95)', display: 'flex', alignItems: 'center',
                    justifyContent: 'center', gap: '10px', padding: '16px',
                  }} onClick={e => e.stopPropagation()}>
                    <span style={{ fontSize: '13px', color: COLORS.textSecondary, flex: 1 }}>¿Eliminar este evento?</span>
                    <button onClick={() => { onDelete(ev.id); setConfirmDelete(null); }} style={{
                      padding: '8px 16px', borderRadius: '8px', border: 'none',
                      background: COLORS.redSoft, color: COLORS.red,
                      fontSize: '13px', fontWeight: '600', cursor: 'pointer', fontFamily: 'inherit',
                    }}>Sí</button>
                    <button onClick={() => setConfirmDelete(null)} style={{
                      padding: '8px 16px', borderRadius: '8px', border: 'none',
                      background: 'rgba(255,255,255,0.05)', color: COLORS.textSecondary,
                      fontSize: '13px', cursor: 'pointer', fontFamily: 'inherit',
                    }}>No</button>
                  </div>
                )}

                <div style={{ display: 'flex', gap: '14px', alignItems: 'center' }}>
                  <div style={{
                    width: '46px', height: '46px', borderRadius: '13px',
                    background: 'rgba(255,255,255,0.04)', display: 'flex',
                    alignItems: 'center', justifyContent: 'center', fontSize: '22px', flexShrink: 0,
                  }}>{ev.icon || '💰'}</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: '600', fontSize: '15px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {ev.eventName || 'Sin nombre'}
                    </div>
                    <div style={{ color: COLORS.textTertiary, fontSize: '12px', marginTop: '3px', display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      <span>{ev.participants.length}p · {ev.expenses.length} gastos</span>
                      {res && <span>· {formatMoney(res.totalSpent)}</span>}
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '6px', flexShrink: 0 }}>
                    <span style={{ fontSize: '11px', color: COLORS.textTertiary }}>{relativeDate(ev.updatedAt)}</span>
                    <div style={{ display: 'flex', gap: '4px' }}>
                      {allSettled && <span style={{ fontSize: '10px', padding: '2px 7px', borderRadius: '5px', background: COLORS.greenSoft, color: COLORS.green, fontWeight: '600' }}>✓</span>}
                      <button onClick={e => { e.stopPropagation(); onDuplicate(ev.id); }} style={{
                        width: '28px', height: '28px', borderRadius: '7px', border: 'none',
                        background: 'rgba(255,255,255,0.04)', color: COLORS.textTertiary,
                        cursor: 'pointer', fontSize: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center',
                      }} title="Duplicar">⧉</button>
                      <button onClick={e => { e.stopPropagation(); setConfirmDelete(ev.id); }} style={{
                        width: '28px', height: '28px', borderRadius: '7px', border: 'none',
                        background: 'rgba(255,255,255,0.04)', color: COLORS.textTertiary,
                        cursor: 'pointer', fontSize: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center',
                      }} title="Eliminar">🗑</button>
                    </div>
                  </div>
                </div>
              </div>
            </Fade>
          );
        })}
      </div>

      {events.length === 0 && (
        <Fade delay={150}>
          <div style={{ textAlign: 'center', padding: '48px 20px', color: COLORS.textTertiary }}>
            <div style={{ fontSize: '40px', marginBottom: '12px', opacity: 0.4 }}>📋</div>
            <p style={{ fontSize: '14px' }}>Todavía no tenés eventos</p>
          </div>
        </Fade>
      )}
    </div>
  );
};

// ============== EVENT EDITOR ==============
const EventEditor = ({ event, onUpdate, onBack, showToast }) => {
  const [tab, setTab] = useState('people');
  const [newP, setNewP] = useState({ name: '', paymentInfo: '' });
  const [newExp, setNewExp] = useState({ description: '', amount: '', paidBy: '', sharedBy: [], category: 'food', receipt: null });
  const [editingP, setEditingP] = useState(null);
  const [editingExp, setEditingExp] = useState(null);
  const [expandedPerson, setExpandedPerson] = useState(null);
  const [showIconPicker, setShowIconPicker] = useState(false);
  const [templates, setTemplates] = useState(() => loadTemplates());
  const [showTemplatePanel, setShowTemplatePanel] = useState(false);
  const [newTemplateName, setNewTemplateName] = useState('');
  const [confirmDeleteTpl, setConfirmDeleteTpl] = useState(null);
  const fileRef = useRef(null);

  const { eventName, participants, expenses, settled, icon } = event;

  const update = useCallback((changes) => {
    onUpdate({ ...event, ...changes, updatedAt: new Date().toISOString() });
  }, [event, onUpdate]);

  const setEventName = (v) => update({ eventName: v });
  const setParticipants = (fn) => update({ participants: typeof fn === 'function' ? fn(participants) : fn });
  const setExpenses = (fn) => update({ expenses: typeof fn === 'function' ? fn(expenses) : fn });
  const setSettled = (fn) => update({ settled: typeof fn === 'function' ? fn(settled) : fn });

  const addParticipant = () => {
    if (!newP.name.trim()) return;
    setParticipants(prev => [...prev, { id: uid(), name: newP.name.trim(), paymentInfo: newP.paymentInfo.trim() }]);
    setNewP({ name: '', paymentInfo: '' });
    showToast('Participante agregado');
  };

  const removeParticipant = (id) => {
    setParticipants(prev => prev.filter(p => p.id !== id));
    setExpenses(prev => prev.map(e => ({ ...e, paidBy: e.paidBy === id ? '' : e.paidBy, sharedBy: e.sharedBy.filter(pid => pid !== id) })).filter(e => e.paidBy !== ''));
  };

  const updateParticipant = () => {
    if (!editingP?.name.trim()) return;
    setParticipants(prev => prev.map(p => p.id === editingP.id ? editingP : p));
    setEditingP(null);
  };

  const addExpense = () => {
    if (!newExp.description.trim() || !newExp.amount || !newExp.paidBy) return;
    setExpenses(prev => [...prev, {
      id: uid(), description: newExp.description.trim(),
      amount: parseAmount(newExp.amount), paidBy: newExp.paidBy,
      sharedBy: newExp.sharedBy.length > 0 ? newExp.sharedBy : participants.map(p => p.id),
      category: newExp.category, receipt: newExp.receipt,
    }]);
    setNewExp({ description: '', amount: '', paidBy: '', sharedBy: [], category: 'food', receipt: null });
    showToast('Gasto agregado');
  };

  const removeExpense = (id) => setExpenses(prev => prev.filter(e => e.id !== id));

  const updateExpense = () => {
    if (!editingExp) return;
    setExpenses(prev => prev.map(e => e.id === editingExp.id ? { ...editingExp, amount: typeof editingExp.amount === 'string' ? parseAmount(editingExp.amount) : editingExp.amount } : e));
    setEditingExp(null);
  };

  const toggleSharedBy = (pid, editing = false) => {
    if (editing && editingExp) {
      const c = editingExp.sharedBy;
      setEditingExp({ ...editingExp, sharedBy: c.includes(pid) ? c.filter(i => i !== pid) : [...c, pid] });
    } else {
      const c = newExp.sharedBy;
      setNewExp({ ...newExp, sharedBy: c.includes(pid) ? c.filter(i => i !== pid) : [...c, pid] });
    }
  };

  const handleImage = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => {
      if (editingExp) setEditingExp({ ...editingExp, receipt: reader.result });
      else setNewExp({ ...newExp, receipt: reader.result });
    };
    reader.readAsDataURL(file);
  };

  // Template handlers
  const saveAsTemplate = () => {
    const name = newTemplateName.trim();
    if (!name || participants.length === 0) return;
    const tpl = { id: uid(), name, people: participants.map(p => ({ name: p.name, paymentInfo: p.paymentInfo || '' })), createdAt: new Date().toISOString() };
    const updated = [...templates, tpl];
    setTemplates(updated);
    saveTemplates(updated);
    setNewTemplateName('');
    showToast('Plantilla guardada');
  };

  const loadTemplate = (tpl) => {
    const newPeople = tpl.people.map(p => ({ id: uid(), name: p.name, paymentInfo: p.paymentInfo || '' }));
    // Merge: add only people whose names don't already exist
    const existingNames = new Set(participants.map(p => p.name.toLowerCase()));
    const toAdd = newPeople.filter(p => !existingNames.has(p.name.toLowerCase()));
    if (toAdd.length === 0) { showToast('Todos ya están agregados'); return; }
    setParticipants(prev => [...prev, ...toAdd]);
    showToast(`${toAdd.length} persona${toAdd.length !== 1 ? 's' : ''} agregada${toAdd.length !== 1 ? 's' : ''}`);
  };

  const deleteTemplate = (id) => {
    const updated = templates.filter(t => t.id !== id);
    setTemplates(updated);
    saveTemplates(updated);
    setConfirmDeleteTpl(null);
    showToast('Plantilla eliminada');
  };

  const results = useMemo(() => calculateSplits(participants, expenses), [participants, expenses]);

  const shareResults = async () => {
    if (!results) return;
    const text = generateShareText(participants, expenses, results, eventName);
    if (navigator.share) { try { await navigator.share({ text }); return; } catch {} }
    navigator.clipboard?.writeText(text);
    showToast('Copiado al portapapeles');
  };

  const shareWhatsApp = () => {
    if (!results) return;
    const text = generateShareText(participants, expenses, results, eventName);
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
  };

  const downloadImage = () => {
    if (!results) return;
    try {
      const canvas = generateSummaryImage(participants, expenses, results, eventName, icon);
      canvas.toBlob((blob) => {
        if (!blob) { showToast('Error al generar imagen'); return; }
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.download = `${eventName || 'gastos'}-resumen.png`;
        link.href = url;
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        setTimeout(() => { document.body.removeChild(link); URL.revokeObjectURL(url); }, 100);
        showToast('Imagen descargada');
      }, 'image/png');
    } catch (e) { showToast('Error al generar imagen'); }
  };

  const shareImage = async () => {
    if (!results) return;
    try {
      const canvas = generateSummaryImage(participants, expenses, results, eventName, icon);
      canvas.toBlob(async (blob) => {
        if (!blob) { showToast('Error al generar imagen'); return; }
        const file = new File([blob], `${eventName || 'gastos'}-resumen.png`, { type: 'image/png' });
        if (navigator.share && navigator.canShare?.({ files: [file] })) {
          try { await navigator.share({ files: [file], text: eventName || 'División de gastos' }); return; } catch {}
        }
        // Fallback: download
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.download = file.name;
        link.href = url;
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        setTimeout(() => { document.body.removeChild(link); URL.revokeObjectURL(url); }, 100);
        showToast('Imagen descargada');
      }, 'image/png');
    } catch (e) { showToast('Error al generar imagen'); }
  };

  const maxBalance = results ? Math.max(...results.balances.map(b => Math.abs(b.balance)), 1) : 1;
  const sortedCategories = results ? Object.entries(results.categoryTotals).sort((a, b) => b[1] - a[1]) : [];

  const tabItems = [
    { id: 'people', label: 'Personas', count: participants.length },
    { id: 'expenses', label: 'Gastos', count: expenses.length },
    { id: 'results', label: 'Resultado', count: results?.transactions.length },
  ];

  return (
    <div style={{ maxWidth: '480px', margin: '0 auto', padding: '0 16px 120px' }}>

      {/* Header */}
      <Fade>
        <header style={{ padding: '20px 0 20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
            <button onClick={onBack} style={{
              width: '36px', height: '36px', borderRadius: '10px', border: 'none',
              background: 'rgba(255,255,255,0.04)', color: COLORS.textSecondary,
              cursor: 'pointer', fontSize: '16px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
            }}>←</button>
            <div style={{ flex: 1, textAlign: 'center' }}>
              <button onClick={() => setShowIconPicker(!showIconPicker)} style={{
                background: 'none', border: 'none', fontSize: '28px', cursor: 'pointer', padding: '4px', borderRadius: '8px',
              }}>{icon || '💰'}</button>
            </div>
            <div style={{ width: '36px' }} />
          </div>

          {showIconPicker && (
            <div style={{
              display: 'flex', flexWrap: 'wrap', gap: '6px', justifyContent: 'center',
              padding: '12px', background: COLORS.surface, borderRadius: '12px',
              border: `1px solid ${COLORS.border}`, marginBottom: '12px', animation: 'fadeIn 0.2s ease',
            }}>
              {EVENT_ICONS.map(ic => (
                <button key={ic} onClick={() => { update({ icon: ic }); setShowIconPicker(false); }} style={{
                  width: '40px', height: '40px', borderRadius: '8px', border: 'none',
                  background: icon === ic ? COLORS.accentSoft : 'transparent', cursor: 'pointer', fontSize: '20px',
                }}>{ic}</button>
              ))}
            </div>
          )}

          <input type="text" value={eventName} onChange={e => setEventName(e.target.value)} placeholder="Nombre del evento"
            style={{ display: 'block', width: '100%', background: 'transparent', border: 'none', color: COLORS.text, fontSize: '20px', fontWeight: '700', textAlign: 'center', fontFamily: 'inherit', outline: 'none', padding: '4px 0' }} />
          <p style={{ color: COLORS.textTertiary, fontSize: '13px', marginTop: '6px', textAlign: 'center' }}>
            {participants.length} personas · {expenses.length} gastos{results && ` · ${formatMoney(results.totalSpent)}`}
          </p>
        </header>
      </Fade>

      {/* Tabs */}
      <Fade delay={50}>
        <nav style={{ display: 'flex', gap: '4px', padding: '4px', background: COLORS.surface, borderRadius: '12px', marginBottom: '20px', border: `1px solid ${COLORS.border}` }}>
          {tabItems.map(t => (
            <button key={t.id} onClick={() => setTab(t.id)} style={{
              flex: 1, padding: '10px 6px', border: 'none', borderRadius: '9px',
              background: tab === t.id ? 'rgba(255,255,255,0.07)' : 'transparent',
              color: tab === t.id ? COLORS.text : COLORS.textTertiary,
              fontSize: '13px', fontWeight: '600', cursor: 'pointer', fontFamily: 'inherit', transition: 'all 0.2s',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
            }}>
              {t.label}
              {t.count > 0 && <span style={{ width: '18px', height: '18px', borderRadius: '5px', fontSize: '10px', background: tab === t.id ? COLORS.accentSoft : 'rgba(255,255,255,0.05)', color: tab === t.id ? COLORS.accent : COLORS.textTertiary, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: '700' }}>{t.count}</span>}
            </button>
          ))}
        </nav>
      </Fade>

      {/* ===== PEOPLE TAB ===== */}
      {tab === 'people' && (<>
        {/* Templates section */}
        <Fade delay={80}>
          <div style={{ marginBottom: '12px' }}>
            <button onClick={() => setShowTemplatePanel(!showTemplatePanel)} style={{
              width: '100%', padding: '12px 16px', borderRadius: '12px',
              background: showTemplatePanel ? COLORS.surfaceAlt : COLORS.surface,
              border: `1px solid ${showTemplatePanel ? COLORS.borderHover : COLORS.border}`,
              color: COLORS.textSecondary, fontSize: '13px', fontWeight: '500',
              cursor: 'pointer', fontFamily: 'inherit', transition: 'all 0.2s',
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '15px' }}>👥</span> Plantillas de grupo
                {templates.length > 0 && <span style={{ fontSize: '11px', padding: '1px 7px', borderRadius: '5px', background: 'rgba(255,255,255,0.05)', color: COLORS.textTertiary }}>{templates.length}</span>}
              </span>
              <span style={{ fontSize: '10px', transition: 'transform 0.2s', transform: showTemplatePanel ? 'rotate(90deg)' : 'rotate(0deg)' }}>▶</span>
            </button>

            {showTemplatePanel && (
              <div style={{ marginTop: '8px', padding: '16px', background: COLORS.surface, borderRadius: '12px', border: `1px solid ${COLORS.border}`, animation: 'fadeIn 0.2s ease' }}>

                {/* Saved templates */}
                {templates.length > 0 && (
                  <div style={{ marginBottom: '14px' }}>
                    <div style={{ fontSize: '11px', fontWeight: '600', color: COLORS.textTertiary, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '8px' }}>Plantillas guardadas</div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      {templates.map(tpl => (
                        <div key={tpl.id} style={{ padding: '10px 12px', borderRadius: '10px', background: 'rgba(255,255,255,0.02)', border: `1px solid ${COLORS.border}`, position: 'relative' }}>
                          {confirmDeleteTpl === tpl.id ? (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <span style={{ fontSize: '12px', color: COLORS.textSecondary, flex: 1 }}>¿Eliminar?</span>
                              <button onClick={() => deleteTemplate(tpl.id)} style={{ padding: '5px 12px', borderRadius: '6px', border: 'none', background: COLORS.redSoft, color: COLORS.red, fontSize: '12px', fontWeight: '600', cursor: 'pointer', fontFamily: 'inherit' }}>Sí</button>
                              <button onClick={() => setConfirmDeleteTpl(null)} style={{ padding: '5px 12px', borderRadius: '6px', border: 'none', background: 'rgba(255,255,255,0.05)', color: COLORS.textTertiary, fontSize: '12px', cursor: 'pointer', fontFamily: 'inherit' }}>No</button>
                            </div>
                          ) : (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ fontWeight: '500', fontSize: '13px' }}>{tpl.name}</div>
                                <div style={{ fontSize: '11px', color: COLORS.textTertiary, marginTop: '2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                  {tpl.people.map(p => p.name).join(', ')}
                                </div>
                              </div>
                              <button onClick={() => loadTemplate(tpl)} style={{ padding: '6px 12px', borderRadius: '7px', border: 'none', background: COLORS.accentSoft, color: COLORS.accent, fontSize: '11px', fontWeight: '600', cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' }}>Cargar</button>
                              <button onClick={() => setConfirmDeleteTpl(tpl.id)} style={{ width: '28px', height: '28px', borderRadius: '7px', border: 'none', background: 'rgba(255,255,255,0.04)', color: COLORS.textTertiary, cursor: 'pointer', fontSize: '11px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>🗑</button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Save current as template */}
                {participants.length > 0 && (
                  <div>
                    <div style={{ fontSize: '11px', fontWeight: '600', color: COLORS.textTertiary, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '8px' }}>
                      Guardar grupo actual como plantilla
                    </div>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <input placeholder="Nombre de la plantilla" value={newTemplateName} onChange={e => setNewTemplateName(e.target.value)} onKeyDown={e => e.key === 'Enter' && saveAsTemplate()} style={{ ...css.input, padding: '10px 12px', fontSize: '13px', flex: 1 }} />
                      <button onClick={saveAsTemplate} disabled={!newTemplateName.trim()} style={{
                        padding: '10px 16px', borderRadius: '10px', border: 'none',
                        background: newTemplateName.trim() ? COLORS.accent : 'rgba(255,255,255,0.05)',
                        color: newTemplateName.trim() ? '#fff' : COLORS.textTertiary,
                        fontSize: '12px', fontWeight: '600', cursor: newTemplateName.trim() ? 'pointer' : 'not-allowed',
                        fontFamily: 'inherit', whiteSpace: 'nowrap', flexShrink: 0,
                      }}>Guardar</button>
                    </div>
                    <div style={{ fontSize: '11px', color: COLORS.textTertiary, marginTop: '6px' }}>
                      Se guardarán {participants.length} persona{participants.length !== 1 ? 's' : ''}: {participants.map(p => p.name).join(', ')}
                    </div>
                  </div>
                )}

                {templates.length === 0 && participants.length === 0 && (
                  <div style={{ textAlign: 'center', padding: '12px', color: COLORS.textTertiary, fontSize: '12px' }}>
                    Agregá participantes y guardalos como plantilla para reutilizarlos
                  </div>
                )}
              </div>
            )}
          </div>
        </Fade>

        <Fade delay={100}>
          <div style={css.card} className="card-hover">
            <div style={{ fontSize: '14px', fontWeight: '600', marginBottom: '14px' }}>Agregar participante</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <input placeholder="Nombre" value={newP.name} onChange={e => setNewP({ ...newP, name: e.target.value })} onKeyDown={e => e.key === 'Enter' && addParticipant()} style={css.input} />
              <input placeholder="Alias / CBU (opcional)" value={newP.paymentInfo} onChange={e => setNewP({ ...newP, paymentInfo: e.target.value })} onKeyDown={e => e.key === 'Enter' && addParticipant()} style={css.input} />
              <button onClick={addParticipant} disabled={!newP.name.trim()} style={{ width: '100%', padding: '13px', border: 'none', borderRadius: '10px', background: newP.name.trim() ? COLORS.accent : 'rgba(255,255,255,0.05)', color: newP.name.trim() ? '#fff' : COLORS.textTertiary, fontSize: '14px', fontWeight: '600', cursor: newP.name.trim() ? 'pointer' : 'not-allowed', fontFamily: 'inherit', transition: 'all 0.2s' }}>Agregar</button>
            </div>
          </div>
        </Fade>
        {participants.length > 0 && (
          <Fade delay={150}><div style={css.card} className="card-hover">
            <div style={{ fontSize: '14px', fontWeight: '600', marginBottom: '14px' }}>Participantes</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {participants.map((p, i) => (
                <Fade key={p.id} delay={i * 30}><div style={{ padding: '12px 14px', borderRadius: '10px', background: 'rgba(255,255,255,0.02)', border: `1px solid ${COLORS.border}` }}>
                  {editingP?.id === p.id ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      <input value={editingP.name} onChange={e => setEditingP({ ...editingP, name: e.target.value })} style={{ ...css.input, padding: '10px 12px', fontSize: '13px' }} />
                      <input placeholder="Alias / CBU" value={editingP.paymentInfo} onChange={e => setEditingP({ ...editingP, paymentInfo: e.target.value })} style={{ ...css.input, padding: '10px 12px', fontSize: '13px' }} />
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button onClick={updateParticipant} style={{ flex: 1, padding: '9px', background: COLORS.accent, border: 'none', borderRadius: '8px', color: '#fff', fontSize: '13px', fontWeight: '600', cursor: 'pointer', fontFamily: 'inherit' }}>Guardar</button>
                        <button onClick={() => setEditingP(null)} style={{ padding: '9px 14px', background: 'rgba(255,255,255,0.05)', border: 'none', borderRadius: '8px', color: COLORS.textSecondary, fontSize: '13px', cursor: 'pointer', fontFamily: 'inherit' }}>Cancelar</button>
                      </div>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <div style={{ fontWeight: '500', fontSize: '14px' }}>{p.name}</div>
                        {p.paymentInfo && <div style={{ color: COLORS.textTertiary, fontSize: '12px', marginTop: '2px' }}>💳 {p.paymentInfo}</div>}
                      </div>
                      <div style={{ display: 'flex', gap: '4px' }}>
                        <IconBtn onClick={() => setEditingP({ ...p })}>✏️</IconBtn>
                        <IconBtn danger onClick={() => removeParticipant(p.id)}>✕</IconBtn>
                      </div>
                    </div>
                  )}
                </div></Fade>
              ))}
            </div>
          </div></Fade>
        )}
        {participants.length === 0 && <Fade delay={150}><div style={{ textAlign: 'center', padding: '48px 20px', color: COLORS.textTertiary }}><div style={{ fontSize: '36px', marginBottom: '12px', opacity: 0.5 }}>👥</div><p style={{ fontSize: '14px' }}>Agregá participantes para comenzar</p></div></Fade>}
      </>)}

      {/* ===== EXPENSES TAB ===== */}
      {tab === 'expenses' && (<>
        {participants.length < 2 ? (
          <Fade delay={100}><div style={{ ...css.card, textAlign: 'center', padding: '40px 20px' }}><div style={{ fontSize: '32px', marginBottom: '12px', opacity: 0.5 }}>⚠️</div><p style={{ color: COLORS.textSecondary, fontSize: '14px', marginBottom: '16px' }}>Necesitás al menos 2 participantes</p><button onClick={() => setTab('people')} style={{ padding: '10px 20px', background: 'rgba(255,255,255,0.05)', border: `1px solid ${COLORS.border}`, borderRadius: '9px', color: COLORS.text, fontSize: '13px', fontWeight: '500', cursor: 'pointer', fontFamily: 'inherit' }}>Ir a Personas</button></div></Fade>
        ) : (<>
          <Fade delay={100}>
            <div style={css.card} className="card-hover">
              <div style={{ fontSize: '14px', fontWeight: '600', marginBottom: '14px' }}>Agregar gasto</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div><span style={css.label}>Categoría</span><div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {CATEGORIES.map(cat => (<button key={cat.id} onClick={() => setNewExp({ ...newExp, category: cat.id })} style={{ padding: '7px 12px', borderRadius: '8px', background: newExp.category === cat.id ? COLORS.accentSoft : 'rgba(255,255,255,0.03)', color: newExp.category === cat.id ? COLORS.accent : COLORS.textSecondary, fontSize: '12px', fontWeight: '500', cursor: 'pointer', fontFamily: 'inherit', border: newExp.category === cat.id ? `1px solid ${COLORS.accentBorder}` : '1px solid transparent', transition: 'all 0.15s' }}>{cat.icon} {cat.label}</button>))}
                </div></div>
                <input placeholder="Descripción" value={newExp.description} onChange={e => setNewExp({ ...newExp, description: e.target.value })} style={css.input} />
                <input placeholder="Monto" inputMode="numeric" value={newExp.amount ? `$ ${newExp.amount}` : ''} onChange={e => setNewExp({ ...newExp, amount: formatInput(e.target.value) })} style={css.input} />
                <div><span style={css.label}>¿Quién pagó?</span><select value={newExp.paidBy} onChange={e => setNewExp({ ...newExp, paidBy: e.target.value })} style={{ ...css.input, cursor: 'pointer', paddingRight: '36px' }}><option value="" style={{ background: COLORS.bg }}>Seleccionar...</option>{participants.map(p => <option key={p.id} value={p.id} style={{ background: COLORS.bg }}>{p.name}</option>)}</select></div>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}><span style={css.label}>¿Entre quiénes?</span><button onClick={() => setNewExp({ ...newExp, sharedBy: participants.map(p => p.id) })} style={{ background: 'none', border: 'none', color: COLORS.accent, fontSize: '11px', fontWeight: '600', cursor: 'pointer', fontFamily: 'inherit' }}>Todos</button></div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {participants.map(p => { const sel = newExp.sharedBy.includes(p.id); return (<button key={p.id} onClick={() => toggleSharedBy(p.id)} style={{ padding: '8px 14px', borderRadius: '8px', background: sel ? COLORS.accentSoft : 'rgba(255,255,255,0.03)', color: sel ? COLORS.accent : COLORS.textSecondary, fontSize: '13px', fontWeight: '500', cursor: 'pointer', fontFamily: 'inherit', border: sel ? `1px solid ${COLORS.accentBorder}` : `1px solid ${COLORS.border}`, transition: 'all 0.15s' }}>{p.name}</button>); })}
                  </div>
                  {newExp.sharedBy.length === 0 && <p style={{ color: COLORS.textTertiary, fontSize: '11px', marginTop: '6px' }}>Si no seleccionás, se divide entre todos</p>}
                </div>
                <div><span style={css.label}>Foto del ticket (opcional)</span>
                  {newExp.receipt ? (<div style={{ position: 'relative' }}><img src={newExp.receipt} alt="" style={{ width: '100%', maxHeight: '120px', objectFit: 'cover', borderRadius: '10px' }} /><button onClick={() => setNewExp({ ...newExp, receipt: null })} style={{ position: 'absolute', top: '6px', right: '6px', width: '24px', height: '24px', background: 'rgba(0,0,0,0.6)', border: 'none', borderRadius: '50%', color: '#fff', cursor: 'pointer', fontSize: '12px' }}>✕</button></div>) :
                  (<button onClick={() => fileRef.current?.click()} style={{ width: '100%', padding: '16px', background: 'rgba(255,255,255,0.02)', border: `1.5px dashed ${COLORS.border}`, borderRadius: '10px', color: COLORS.textTertiary, cursor: 'pointer', fontSize: '13px', fontFamily: 'inherit' }}>📷 Subir imagen</button>)}
                  <input ref={fileRef} type="file" accept="image/*" onChange={handleImage} style={{ display: 'none' }} />
                </div>
                <button onClick={addExpense} disabled={!newExp.description.trim() || !newExp.amount || !newExp.paidBy} style={{ width: '100%', padding: '13px', border: 'none', borderRadius: '10px', background: (newExp.description.trim() && newExp.amount && newExp.paidBy) ? COLORS.accent : 'rgba(255,255,255,0.05)', color: (newExp.description.trim() && newExp.amount && newExp.paidBy) ? '#fff' : COLORS.textTertiary, fontSize: '14px', fontWeight: '600', cursor: (newExp.description.trim() && newExp.amount && newExp.paidBy) ? 'pointer' : 'not-allowed', fontFamily: 'inherit', transition: 'all 0.2s' }}>Agregar gasto</button>
              </div>
            </div>
          </Fade>

          {expenses.length > 0 && (
            <Fade delay={150}><div style={css.card} className="card-hover">
              <div style={{ fontSize: '14px', fontWeight: '600', marginBottom: '14px' }}>Gastos registrados</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {expenses.map((exp) => {
                  const payer = participants.find(p => p.id === exp.paidBy);
                  const cat = CATEGORIES.find(c => c.id === exp.category);
                  const allShared = exp.sharedBy.length === participants.length || exp.sharedBy.length === 0;

                  if (editingExp?.id === exp.id) {
                    return (<div key={exp.id} style={{ padding: '14px', borderRadius: '10px', background: 'rgba(255,255,255,0.02)', border: `1px solid ${COLORS.borderHover}` }}><div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>{CATEGORIES.map(c => (<button key={c.id} onClick={() => setEditingExp({ ...editingExp, category: c.id })} style={{ padding: '5px 10px', borderRadius: '6px', border: editingExp.category === c.id ? `1px solid ${COLORS.accentBorder}` : '1px solid transparent', background: editingExp.category === c.id ? COLORS.accentSoft : 'rgba(255,255,255,0.03)', color: editingExp.category === c.id ? COLORS.accent : COLORS.textTertiary, fontSize: '11px', cursor: 'pointer', fontFamily: 'inherit' }}>{c.icon}</button>))}</div>
                      <input value={editingExp.description} onChange={e => setEditingExp({ ...editingExp, description: e.target.value })} style={{ ...css.input, padding: '10px 12px', fontSize: '13px' }} />
                      <input value={typeof editingExp.amount === 'number' ? `$ ${editingExp.amount.toLocaleString('es-AR')}` : `$ ${editingExp.amount}`} onChange={e => setEditingExp({ ...editingExp, amount: formatInput(e.target.value) })} style={{ ...css.input, padding: '10px 12px', fontSize: '13px' }} />
                      <select value={editingExp.paidBy} onChange={e => setEditingExp({ ...editingExp, paidBy: e.target.value })} style={{ ...css.input, padding: '10px 12px', fontSize: '13px', cursor: 'pointer' }}>{participants.map(p => <option key={p.id} value={p.id} style={{ background: COLORS.bg }}>{p.name}</option>)}</select>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>{participants.map(p => { const sel = editingExp.sharedBy.includes(p.id); return (<button key={p.id} onClick={() => toggleSharedBy(p.id, true)} style={{ padding: '6px 10px', borderRadius: '6px', fontSize: '12px', fontFamily: 'inherit', background: sel ? COLORS.accentSoft : 'rgba(255,255,255,0.03)', color: sel ? COLORS.accent : COLORS.textTertiary, border: sel ? `1px solid ${COLORS.accentBorder}` : `1px solid ${COLORS.border}`, cursor: 'pointer' }}>{p.name}</button>); })}</div>
                      <div style={{ display: 'flex', gap: '6px' }}><button onClick={updateExpense} style={{ flex: 1, padding: '9px', background: COLORS.accent, border: 'none', borderRadius: '8px', color: '#fff', fontSize: '13px', fontWeight: '600', cursor: 'pointer', fontFamily: 'inherit' }}>Guardar</button><button onClick={() => setEditingExp(null)} style={{ padding: '9px 14px', background: 'rgba(255,255,255,0.05)', border: 'none', borderRadius: '8px', color: COLORS.textSecondary, fontSize: '13px', cursor: 'pointer', fontFamily: 'inherit' }}>Cancelar</button></div>
                    </div></div>);
                  }

                  return (<div key={exp.id} style={{ padding: '12px 14px', borderRadius: '10px', background: 'rgba(255,255,255,0.02)', border: `1px solid ${COLORS.border}` }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <div style={{ display: 'flex', gap: '10px', flex: 1 }}>
                        <div style={{ width: '36px', height: '36px', borderRadius: '9px', background: 'rgba(255,255,255,0.04)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '16px', flexShrink: 0 }}>{cat?.icon || '📦'}</div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: '500', fontSize: '14px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{exp.description}</div>
                          <div style={{ color: COLORS.textTertiary, fontSize: '12px', marginTop: '2px' }}>{payer?.name || '?'} · {allShared ? 'Todos' : `${exp.sharedBy.length}p`}</div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <div style={{ color: COLORS.green, fontWeight: '700', fontSize: '15px', fontFamily: "'JetBrains Mono', monospace", whiteSpace: 'nowrap' }}>{formatMoney(exp.amount)}</div>
                        <div style={{ display: 'flex', gap: '3px' }}><IconBtn onClick={() => setEditingExp({ ...exp })}>✏️</IconBtn><IconBtn danger onClick={() => removeExpense(exp.id)}>✕</IconBtn></div>
                      </div>
                    </div>
                  </div>);
                })}
              </div>
            </div></Fade>
          )}
          {expenses.length === 0 && <Fade delay={150}><div style={{ textAlign: 'center', padding: '48px 20px', color: COLORS.textTertiary }}><div style={{ fontSize: '36px', marginBottom: '12px', opacity: 0.5 }}>🧾</div><p style={{ fontSize: '14px' }}>Agregá gastos para calcular</p></div></Fade>}
        </>)}
      </>)}

      {/* ===== RESULTS TAB ===== */}
      {tab === 'results' && (<>
        {!results ? (
          <Fade delay={100}><div style={{ ...css.card, textAlign: 'center', padding: '40px 20px' }}><div style={{ fontSize: '32px', marginBottom: '12px', opacity: 0.5 }}>📊</div><p style={{ color: COLORS.textSecondary, fontSize: '14px', marginBottom: '16px' }}>Necesitás al menos 2 personas y 1 gasto</p><button onClick={() => setTab(participants.length < 2 ? 'people' : 'expenses')} style={{ padding: '10px 20px', background: 'rgba(255,255,255,0.05)', border: `1px solid ${COLORS.border}`, borderRadius: '9px', color: COLORS.text, fontSize: '13px', fontWeight: '500', cursor: 'pointer', fontFamily: 'inherit' }}>{participants.length < 2 ? 'Agregar personas' : 'Agregar gastos'}</button></div></Fade>
        ) : (<>
          {/* Summary */}
          <Fade delay={80}><div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '12px' }}>
            <div style={{ ...css.card, marginBottom: 0, textAlign: 'center', padding: '16px' }}>
              <div style={{ color: COLORS.textTertiary, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '6px' }}>Total</div>
              <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '18px', fontWeight: '700' }}>{formatMoney(results.totalSpent)}</div>
            </div>
            <div style={{ ...css.card, marginBottom: 0, textAlign: 'center', padding: '16px', background: COLORS.accentSoft, border: `1px solid ${COLORS.accentBorder}` }}>
              <div style={{ color: COLORS.textTertiary, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '6px' }}>Promedio</div>
              <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '18px', fontWeight: '700', color: COLORS.accent }}>{formatMoney(results.totalSpent / participants.length)}</div>
            </div>
          </div></Fade>

          {/* Categories */}
          {sortedCategories.length > 1 && (<Fade delay={120}><div style={css.card} className="card-hover">
            <div style={{ fontSize: '14px', fontWeight: '600', marginBottom: '14px' }}>Por categoría</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {sortedCategories.map(([catId, total]) => { const cat = CATEGORIES.find(c => c.id === catId); const pct = (total / results.totalSpent) * 100; return (<div key={catId}><div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}><span style={{ fontSize: '13px', color: COLORS.textSecondary }}>{cat?.icon} {cat?.label || catId}</span><span style={{ fontSize: '12px', fontFamily: "'JetBrains Mono', monospace", color: COLORS.text }}>{formatMoney(total)} <span style={{ color: COLORS.textTertiary }}>({Math.round(pct)}%)</span></span></div><div style={{ height: '4px', borderRadius: '2px', background: 'rgba(255,255,255,0.04)', overflow: 'hidden' }}><div style={{ width: `${pct}%`, height: '100%', borderRadius: '2px', background: COLORS.accent, transition: 'width 0.6s cubic-bezier(0.16,1,0.3,1)' }} /></div></div>); })}
            </div>
          </div></Fade>)}

          {/* Balance with detail */}
          <Fade delay={160}><div style={css.card} className="card-hover">
            <div style={{ fontSize: '14px', fontWeight: '600', marginBottom: '4px' }}>Balance individual</div>
            <p style={{ fontSize: '11px', color: COLORS.textTertiary, marginBottom: '14px' }}>Tocá una persona para ver el detalle</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {results.balances.map(b => {
                const pct = Math.abs(b.balance) / maxBalance;
                const isPositive = b.balance > 0.01;
                const isNegative = b.balance < -0.01;
                const isExpanded = expandedPerson === b.id;
                const detail = results.personDetails[b.id];

                return (<div key={b.id} style={{ borderRadius: '12px', overflow: 'hidden', transition: 'all 0.3s', border: `1px solid ${isExpanded ? COLORS.borderHover : COLORS.border}`, background: isExpanded ? 'rgba(255,255,255,0.02)' : 'transparent' }}>
                  <button onClick={() => setExpandedPerson(isExpanded ? null : b.id)} style={{ width: '100%', padding: '12px 14px', border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit', color: 'inherit', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', width: '100%' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontSize: '10px', transition: 'transform 0.2s', transform: isExpanded ? 'rotate(90deg)' : 'rotate(0deg)', color: COLORS.textTertiary }}>▶</span>
                        <span style={{ fontWeight: '500', fontSize: '14px', color: COLORS.text }}>{b.name}</span>
                        <span style={{ color: COLORS.textTertiary, fontSize: '12px' }}>pagó {formatMoney(b.paid)}</span>
                      </div>
                      <span style={{ fontFamily: "'JetBrains Mono', monospace", fontWeight: '700', fontSize: '13px', color: isPositive ? COLORS.green : isNegative ? COLORS.red : COLORS.textTertiary }}>
                        {isPositive ? '+' : isNegative ? '-' : ''}{formatMoney(Math.abs(b.balance))}
                      </span>
                    </div>
                    <div style={{ display: 'flex', height: '5px', borderRadius: '3px', background: 'rgba(255,255,255,0.04)', overflow: 'hidden', width: '100%' }}>
                      {isPositive && <div style={{ width: `${pct * 100}%`, height: '100%', borderRadius: '3px', background: `linear-gradient(90deg, ${COLORS.greenSoft}, ${COLORS.green})`, transition: 'width 0.6s cubic-bezier(0.16,1,0.3,1)' }} />}
                      {isNegative && <div style={{ width: `${pct * 100}%`, height: '100%', borderRadius: '3px', background: `linear-gradient(90deg, ${COLORS.redSoft}, ${COLORS.red})`, transition: 'width 0.6s cubic-bezier(0.16,1,0.3,1)' }} />}
                    </div>
                  </button>

                  {isExpanded && detail && (<div style={{ padding: '0 14px 16px', animation: 'fadeIn 0.25s ease' }}>
                    <div style={{ height: '1px', background: COLORS.border, margin: '0 0 14px' }} />
                    {detail.paidItems.length > 0 && (<div style={{ marginBottom: '16px' }}>
                      <div style={{ fontSize: '11px', fontWeight: '600', color: COLORS.green, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}><span style={{ width: '18px', height: '18px', borderRadius: '5px', background: COLORS.greenSoft, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '10px' }}>↑</span>Pagó</div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        {detail.paidItems.map((item, i) => { const c = CATEGORIES.find(ct => ct.id === item.category); return (<div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', borderRadius: '8px', background: 'rgba(92,184,122,0.04)' }}><div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1 }}><span style={{ fontSize: '13px', flexShrink: 0 }}>{c?.icon || '📦'}</span><span style={{ fontSize: '13px', color: COLORS.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.description}</span><span style={{ fontSize: '11px', color: COLORS.textTertiary, flexShrink: 0 }}>÷{item.sharedCount}</span></div><span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '12px', fontWeight: '600', color: COLORS.green, flexShrink: 0, marginLeft: '8px' }}>{formatMoney(item.amount)}</span></div>); })}
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 10px', marginTop: '4px', fontSize: '12px', color: COLORS.textSecondary }}><span>Total pagado</span><span style={{ fontFamily: "'JetBrains Mono', monospace", fontWeight: '700', color: COLORS.green }}>{formatMoney(detail.totalPaid)}</span></div>
                    </div>)}

                    <div style={{ marginBottom: '16px' }}>
                      <div style={{ fontSize: '11px', fontWeight: '600', color: COLORS.accent, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}><span style={{ width: '18px', height: '18px', borderRadius: '5px', background: COLORS.accentSoft, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '10px' }}>↓</span>Consumió</div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        {detail.consumedItems.map((item, i) => { const c = CATEGORIES.find(ct => ct.id === item.category); const payerName = participants.find(p => p.id === item.paidById)?.name || '?'; const isSelf = item.paidById === b.id; return (<div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', borderRadius: '8px', background: 'rgba(232,115,90,0.04)' }}><div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1 }}><span style={{ fontSize: '13px', flexShrink: 0 }}>{c?.icon || '📦'}</span><div style={{ minWidth: 0 }}><div style={{ fontSize: '13px', color: COLORS.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.description}</div><div style={{ fontSize: '10px', color: COLORS.textTertiary, marginTop: '1px' }}>{formatMoney(item.totalAmount)} ÷ {item.sharedCount}{!isSelf && ` · pagó ${payerName}`}</div></div></div><span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: '12px', fontWeight: '600', color: COLORS.accent, flexShrink: 0, marginLeft: '8px' }}>{formatMoney(Math.round(item.myShare))}</span></div>); })}
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 10px', marginTop: '4px', fontSize: '12px', color: COLORS.textSecondary }}><span>Total consumido</span><span style={{ fontFamily: "'JetBrains Mono', monospace", fontWeight: '700', color: COLORS.accent }}>{formatMoney(Math.round(detail.totalConsumed))}</span></div>
                    </div>

                    <div style={{ padding: '12px', borderRadius: '10px', background: isPositive ? 'rgba(92,184,122,0.06)' : isNegative ? 'rgba(224,92,92,0.06)' : 'rgba(255,255,255,0.02)', border: `1px solid ${isPositive ? 'rgba(92,184,122,0.15)' : isNegative ? 'rgba(224,92,92,0.15)' : COLORS.border}` }}>
                      <div style={{ fontSize: '11px', fontWeight: '600', color: COLORS.textSecondary, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '10px' }}>Cálculo</div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '13px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: COLORS.textSecondary }}>Pagó en total</span><span style={{ fontFamily: "'JetBrains Mono', monospace", fontWeight: '600', color: COLORS.green }}>{formatMoney(Math.round(detail.totalPaid))}</span></div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: COLORS.textSecondary }}>Le correspondía</span><span style={{ fontFamily: "'JetBrains Mono', monospace", fontWeight: '600', color: COLORS.accent }}>−{formatMoney(Math.round(detail.totalConsumed))}</span></div>
                        <div style={{ height: '1px', background: COLORS.border, margin: '2px 0' }} />
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><span style={{ fontWeight: '600', color: COLORS.text }}>Balance</span><span style={{ fontFamily: "'JetBrains Mono', monospace", fontWeight: '700', fontSize: '15px', color: isPositive ? COLORS.green : isNegative ? COLORS.red : COLORS.textTertiary }}>{isPositive ? '+' : isNegative ? '−' : ''}{formatMoney(Math.abs(Math.round(b.balance)))}</span></div>
                      </div>
                      <div style={{ marginTop: '10px', padding: '8px 10px', borderRadius: '8px', background: 'rgba(255,255,255,0.03)', fontSize: '12px', color: COLORS.textSecondary, lineHeight: '1.5' }}>
                        {isPositive && <>{b.name} pagó <strong style={{ color: COLORS.green }}>{formatMoney(Math.round(detail.totalPaid))}</strong> pero solo le correspondía <strong style={{ color: COLORS.accent }}>{formatMoney(Math.round(detail.totalConsumed))}</strong>. Por eso, le deben devolver <strong style={{ color: COLORS.green }}>{formatMoney(Math.abs(Math.round(b.balance)))}</strong>.</>}
                        {isNegative && <>{b.name} pagó <strong style={{ color: COLORS.green }}>{formatMoney(Math.round(detail.totalPaid))}</strong> pero consumió por <strong style={{ color: COLORS.accent }}>{formatMoney(Math.round(detail.totalConsumed))}</strong>. Por eso, debe transferir <strong style={{ color: COLORS.red }}>{formatMoney(Math.abs(Math.round(b.balance)))}</strong>.</>}
                        {!isPositive && !isNegative && <>{b.name} pagó exactamente lo que le correspondía. No tiene deudas ni créditos.</>}
                      </div>
                    </div>
                  </div>)}
                </div>);
              })}
            </div>
          </div></Fade>

          {/* Transactions */}
          <Fade delay={200}><div style={css.card} className="card-hover">
            <div style={{ fontSize: '14px', fontWeight: '600', marginBottom: '14px' }}>Movimientos</div>
            {results.transactions.length > 0 ? (<div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {results.transactions.map((t, idx) => { const key = `${t.fromId}-${t.toId}`; const isSettled = settled[key]; return (<div key={idx} style={{ padding: '14px', borderRadius: '12px', background: isSettled ? COLORS.greenSoft : 'rgba(255,255,255,0.02)', border: `1px solid ${isSettled ? 'rgba(92,184,122,0.2)' : COLORS.border}`, transition: 'all 0.3s', opacity: isSettled ? 0.7 : 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: isSettled ? COLORS.greenSoft : COLORS.accentSoft, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '14px', flexShrink: 0 }}>{isSettled ? '✓' : '→'}</div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: '13px', marginBottom: '2px' }}><strong>{t.from}</strong><span style={{ color: COLORS.textTertiary, margin: '0 6px' }}>→</span><strong>{t.to}</strong></div>
                    <div style={{ fontFamily: "'JetBrains Mono', monospace", fontWeight: '700', fontSize: '18px', color: isSettled ? COLORS.green : COLORS.accent, textDecoration: isSettled ? 'line-through' : 'none' }}>{formatMoney(t.amount)}</div>
                    {t.toPaymentInfo && <div style={{ marginTop: '6px', padding: '5px 10px', borderRadius: '6px', background: 'rgba(255,255,255,0.04)', fontSize: '12px', color: COLORS.textSecondary, display: 'inline-block' }}>💳 {t.toPaymentInfo}</div>}
                  </div>
                  <button onClick={() => setSettled(prev => ({ ...prev, [key]: !prev[key] }))} style={{ padding: '8px 12px', borderRadius: '8px', border: 'none', background: isSettled ? COLORS.green : 'rgba(255,255,255,0.05)', color: isSettled ? '#fff' : COLORS.textSecondary, fontSize: '12px', fontWeight: '600', cursor: 'pointer', fontFamily: 'inherit', transition: 'all 0.2s', whiteSpace: 'nowrap' }}>{isSettled ? '✓ Pagado' : 'Marcar'}</button>
                </div>
              </div>); })}
              {(() => { const total = results.transactions.length; const done = results.transactions.filter(t => settled[`${t.fromId}-${t.toId}`]).length; return (<div style={{ marginTop: '8px', padding: '12px', borderRadius: '10px', background: 'rgba(255,255,255,0.02)' }}><div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}><span style={{ fontSize: '12px', color: COLORS.textTertiary }}>Progreso de pagos</span><span style={{ fontSize: '12px', fontWeight: '600', color: done === total ? COLORS.green : COLORS.textSecondary }}>{done}/{total}</span></div><div style={{ height: '4px', borderRadius: '2px', background: 'rgba(255,255,255,0.04)', overflow: 'hidden' }}><div style={{ width: `${(done / total) * 100}%`, height: '100%', borderRadius: '2px', background: done === total ? COLORS.green : COLORS.accent, transition: 'width 0.4s cubic-bezier(0.16,1,0.3,1)' }} /></div></div>); })()}
            </div>) : (<div style={{ textAlign: 'center', padding: '24px' }}><div style={{ fontSize: '28px', marginBottom: '8px' }}>🎉</div><div style={{ fontWeight: '600', fontSize: '14px' }}>¡Todo equilibrado!</div><div style={{ color: COLORS.textTertiary, fontSize: '12px', marginTop: '4px' }}>No hay movimientos pendientes</div></div>)}
          </div></Fade>

          {/* Share & Export */}
          <Fade delay={240}><div style={css.card} className="card-hover">
            <div style={{ fontSize: '14px', fontWeight: '600', marginBottom: '14px' }}>Compartir</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '10px' }}>
              <button onClick={shareWhatsApp} style={{ padding: '12px', borderRadius: '10px', border: 'none', background: 'rgba(37,211,102,0.12)', color: '#25D366', fontSize: '13px', fontWeight: '600', cursor: 'pointer', fontFamily: 'inherit' }}>💬 WhatsApp</button>
              <button onClick={shareResults} style={{ padding: '12px', borderRadius: '10px', border: `1px solid ${COLORS.border}`, background: 'rgba(255,255,255,0.03)', color: COLORS.textSecondary, fontSize: '13px', fontWeight: '600', cursor: 'pointer', fontFamily: 'inherit' }}>📋 Copiar</button>
            </div>
            <div style={{ fontSize: '14px', fontWeight: '600', marginBottom: '6px', marginTop: '16px' }}>Resumen visual</div>
            <p style={{ fontSize: '11px', color: COLORS.textTertiary, marginBottom: '10px' }}>Imagen lista para compartir en redes o por chat</p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              <button onClick={shareImage} style={{ padding: '12px', borderRadius: '10px', border: 'none', background: COLORS.accentSoft, color: COLORS.accent, fontSize: '13px', fontWeight: '600', cursor: 'pointer', fontFamily: 'inherit' }}>📤 Compartir</button>
              <button onClick={downloadImage} style={{ padding: '12px', borderRadius: '10px', border: `1px solid ${COLORS.border}`, background: 'rgba(255,255,255,0.03)', color: COLORS.textSecondary, fontSize: '13px', fontWeight: '600', cursor: 'pointer', fontFamily: 'inherit' }}>💾 Descargar</button>
            </div>
            <div style={{ fontSize: '14px', fontWeight: '600', marginBottom: '6px', marginTop: '16px' }}>Exportar datos</div>
            <p style={{ fontSize: '11px', color: COLORS.textTertiary, marginBottom: '10px' }}>Planilla con gastos, balances y movimientos</p>
            <button onClick={() => downloadCSV(participants, expenses, results, eventName, showToast)} style={{
              width: '100%', padding: '12px', borderRadius: '10px',
              border: `1px solid ${COLORS.border}`, background: 'rgba(255,255,255,0.03)',
              color: COLORS.textSecondary, fontSize: '13px', fontWeight: '600',
              cursor: 'pointer', fontFamily: 'inherit', display: 'flex',
              alignItems: 'center', justifyContent: 'center', gap: '6px',
            }}>📊 Descargar CSV / Excel</button>
          </div></Fade>
        </>)}
      </>)}
    </div>
  );
};

// ============== MAIN APP ==============
export default function App() {
  const [events, setEvents] = useState([]);
  const [activeEventId, setActiveEventId] = useState(null);
  const [toast, setToast] = useState(null);

  useEffect(() => {
    const loaded = loadEvents();
    setEvents(loaded);
    if (loaded.length === 1 && loaded[0].participants.length > 0) setActiveEventId(loaded[0].id);
  }, []);

  useEffect(() => {
    if (events.length > 0 || localStorage.getItem('splitGastosEvents')) saveEvents(events);
  }, [events]);

  const showToast = useCallback((msg) => { setToast(msg); setTimeout(() => setToast(null), 2200); }, []);

  const createEvent = () => { const ev = createBlankEvent(); setEvents(prev => [...prev, ev]); setActiveEventId(ev.id); };
  const deleteEvent = (id) => { setEvents(prev => prev.filter(e => e.id !== id)); if (activeEventId === id) setActiveEventId(null); showToast('Evento eliminado'); };
  const duplicateEvent = (id) => { const src = events.find(e => e.id === id); if (!src) return; const dup = { ...JSON.parse(JSON.stringify(src)), id: uid(), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), eventName: (src.eventName || 'Sin nombre') + ' (copia)', settled: {} }; setEvents(prev => [...prev, dup]); showToast('Evento duplicado'); };
  const updateEvent = useCallback((updated) => { setEvents(prev => prev.map(e => e.id === updated.id ? updated : e)); }, []);

  const activeEvent = events.find(e => e.id === activeEventId);

  return (
    <div style={{ minHeight: '100vh', background: COLORS.bg, color: COLORS.text, fontFamily: "'DM Sans', -apple-system, sans-serif" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@500;700&display=swap');
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
        input:focus, select:focus { border-color: ${COLORS.accent} !important; }
        input::placeholder { color: ${COLORS.textTertiary}; }
        ::-webkit-scrollbar { width: 4px; }
        ::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.08); border-radius: 2px; }
        select { appearance: none; background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' fill='%23666' viewBox='0 0 16 16'%3E%3Cpath d='M8 11L3 6h10z'/%3E%3C/svg%3E"); background-repeat: no-repeat; background-position: right 14px center; }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes slideUp { from { opacity: 0; transform: translateY(20px); } to { opacity: 1; transform: translateY(0); } }
        .card-hover { transition: border-color 0.2s; }
        .card-hover:hover { border-color: ${COLORS.borderHover}; }
      `}</style>

      {activeEvent ? (
        <EventEditor event={activeEvent} onUpdate={updateEvent} onBack={() => setActiveEventId(null)} showToast={showToast} />
      ) : (
        <HomeScreen events={events} onOpen={setActiveEventId} onCreate={createEvent} onDelete={deleteEvent} onDuplicate={duplicateEvent} />
      )}

      {toast && (
        <div style={{ position: 'fixed', bottom: '24px', left: '50%', transform: 'translateX(-50%)', padding: '10px 20px', borderRadius: '10px', background: COLORS.surface, border: `1px solid ${COLORS.border}`, color: COLORS.text, fontSize: '13px', fontWeight: '500', boxShadow: '0 8px 32px rgba(0,0,0,0.4)', animation: 'slideUp 0.3s cubic-bezier(0.16,1,0.3,1)', zIndex: 1000 }}>{toast}</div>
      )}
    </div>
  );
}
