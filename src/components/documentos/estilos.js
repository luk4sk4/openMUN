// Estilos comunes de los documentos de un comité (tokens del sistema de diseño).
export const ayuda = { margin: 0, fontSize: '0.76rem', color: 'var(--muted-text)', lineHeight: 1.45 };
export const fila = {
  display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap',
  padding: '0.6rem 0.7rem', border: '1px solid var(--subborder-color)', borderRadius: 'var(--border-radius, 6px)',
  backgroundColor: 'var(--card-header-bg)', minWidth: 0
};
export const botonSecundario = {
  display: 'inline-flex', alignItems: 'center', gap: '0.35rem', background: 'transparent',
  border: '1px solid var(--border-color)', borderRadius: 'var(--border-radius, 6px)', color: 'var(--text-color)',
  padding: '0.35rem 0.65rem', fontSize: '0.76rem', fontWeight: '700', cursor: 'pointer', flexShrink: 0
};
export const pastilla = {
  display: 'inline-flex', alignItems: 'center', gap: '0.25rem', fontSize: '0.7rem', fontWeight: '800',
  padding: '0.12rem 0.5rem', borderRadius: '100px', border: '1px solid var(--border-color)', whiteSpace: 'nowrap'
};
export const campo = {
  width: '100%', boxSizing: 'border-box', padding: '0.5rem 0.65rem', fontSize: '0.84rem', color: 'var(--text-color)',
  backgroundColor: 'var(--bg-color)', border: '1px solid var(--border-color)', borderRadius: 'var(--border-radius, 6px)'
};
export const mismaDelegacion = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
