import i18n from '../languages/index.js';
import { identificarPais } from './paises.js';
// ─────────────────────────────────────────────────────────────────────────────
// Utilidades de Banderas e Imágenes de Delegaciones para openMUN
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Convierte un emoji de bandera Unicode (ej: '🇪🇸', '🇨🇦') a su código ISO de 2 letras ('es', 'ca').
 */
export function emojiToIso(emoji) {
  if (!emoji || typeof emoji !== 'string') return null;
  const trimmed = emoji.trim();
  
  // Casos especiales frecuentes
  if (trimmed === '🇺🇳') return 'un';
  if (trimmed === '🇪🇺') return 'eu';
  
  const codePoints = Array.from(trimmed).map(char => char.codePointAt(0));
  if (codePoints.length >= 2) {
    const [c1, c2] = codePoints;
    // Regional Indicator Symbols están en el rango 0x1F1E6 ('A') a 0x1F1FF ('Z')
    if (c1 >= 0x1F1E6 && c1 <= 0x1F1FF && c2 >= 0x1F1E6 && c2 <= 0x1F1FF) {
      const l1 = String.fromCharCode(c1 - 0x1F1E6 + 65);
      const l2 = String.fromCharCode(c2 - 0x1F1E6 + 65);
      return `${l1}${l2}`.toLowerCase();
    }
  }
  return null;
}

/**
 * Normaliza cualquier entrada de bandera (emoji, ISO, nombre o URL).
 * Si recibe un emoji de bandera válido (ej: 🇨🇦), extrae directamente su código ISO (ca)
 * y garantiza que nunca se devuelva '🌐' ni 'un' cuando haya información suficiente.
 */
export function normalizarBandera(input, nombrePais = '') {
  const raw = (input || '').trim();
  const nombreTrim = (nombrePais || '').trim();

  if (!raw && !nombreTrim) return 'un';
  
  // 1. Si ya es una URL web o DataURL Base64
  if (raw.startsWith('data:image/') || raw.startsWith('http://') || raw.startsWith('https://') || raw.startsWith('blob:')) {
    return raw;
  }

  // 2. Si es un emoji de bandera válido (incluyendo regionales Unicode)
  const isoFromEmoji = emojiToIso(raw);
  if (isoFromEmoji && isoFromEmoji !== 'un') {
    return isoFromEmoji;
  }

  // 3. Un código o un nombre escrito en la casilla de la bandera ('es', 'UK', 'ESP', 'Francia').
  const escrito = identificarPais(raw);
  if (escrito && escrito.tipo !== 'parecido' && escrito.iso !== 'un') return escrito.iso;
  if (/^[a-zA-Z]{2}$/.test(raw) && raw.toLowerCase() !== 'un') return raw.toLowerCase();

  // 4. El nombre de la delegación, aunque lleve siglas o faltas.
  const porNombre = identificarPais(nombreTrim);
  if (porNombre) return porNombre.iso;

  // 'un' es lo que se guarda cuando no hay bandera: vale si el nombre tampoco dice cuál es
  if (raw.toLowerCase() === 'un' || isoFromEmoji) {
    return 'un';
  }

  return raw || 'un';
}

/**
 * Retorna la URL de la imagen de la bandera.
 */
export function getFlagImageUrl(bandera, nombrePais = '') {
  const norm = normalizarBandera(bandera, nombrePais);
  
  if (!norm) return null;

  // Si ya es una URL completa o Base64
  if (norm.startsWith('data:image/') || norm.startsWith('http://') || norm.startsWith('https://') || norm.startsWith('blob:')) {
    return norm;
  }

  // Si es un código ISO (ej: 'es', 'un', 'us')
  if (/^[a-z]{2}$/.test(norm)) {
    // Served from the app's own origin (flag-icons, copied to /flags/ at build time by vite.config.js)
    return `/flags/${norm}.svg`;
  }

  return null;
}

/**
 * Obtiene iniciales elegantes de una delegación (ej: "Estados Unidos" -> "EU", "Cruz Roja" -> "CR").
 */
export function obtenerIniciales(nombre = '') {
  const palabras = (nombre || '').trim().split(/\s+/).filter(p => !['de', 'del', 'la', 'las', 'el', 'los', 'y', 'and', 'the', 'of'].includes(p.toLowerCase()));
  if (palabras.length === 0) return 'UN';
  if (palabras.length === 1) return palabras[0].substring(0, 2).toUpperCase();
  return (palabras[0][0] + palabras[1][0]).toUpperCase();
}

/**
 * Genera un color armónico basado en el string para insignias sin bandera.
 */
export function generarColorAvatar(nombre = '') {
  let hash = 0;
  for (let i = 0; i < nombre.length; i++) {
    hash = nombre.charCodeAt(i) + ((hash << 5) - hash);
  }
  const hue = Math.abs(hash % 360);
  return `hsl(${hue}, 65%, 45%)`;
}

/**
 * Procesa y comprime una imagen (File, Blob o Clipboard item) a un DataURL Base64 optimizado (máx 200x150 px).
 * Esto garantiza que la imagen se guarde de forma ultraligera en localStorage y P2P.
 */
export function procesarImagenBandera(fileOrBlob, maxWidth = 200, maxHeight = 150, tipo = 'image/png') {
  return new Promise((resolve, reject) => {
    if (!fileOrBlob) {
      return reject(new Error(i18n.t('ui.noImageFileProvided')));
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;

        // Calcular ratio de reducción manteniendo proporción
        if (width > maxWidth || height > maxHeight) {
          const ratio = Math.min(maxWidth / width, maxHeight / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        
        // Suavizado de imagen de alta calidad
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, width, height);

        // Formato PNG o WebP según soporte
        const dataUrl = canvas.toDataURL(tipo, 0.88);
        resolve(dataUrl);
      };
      img.onerror = () => reject(new Error(i18n.t('ui.couldNotDecodeImage')));
      img.src = e.target.result;
    };
    reader.onerror = () => reject(new Error(i18n.t('ui.errorReadingFile')));
    reader.readAsDataURL(fileOrBlob);
  });
}

/**
 * La imagen de uno de los muchos personajes de un comité: pequeña, porque todas viajan a cada móvil de la sala.
 * Safari no escribe webp y devuelve un png, que en una foto pesa mucho más: entonces va en jpeg.
 */
export async function imagenDePersonaje(archivo) {
  const imagen = await procesarImagenBandera(archivo, 160, 120, 'image/webp');
  return imagen.startsWith('data:image/png') && imagen.length > 20_000 ? procesarImagenBandera(archivo, 160, 120, 'image/jpeg') : imagen;
}

/**
 * Convierte un código ISO (ej: 'es') a su correspondiente emoji de bandera (ej: '🇪🇸').
 */
export function isoToEmoji(iso) {
  if (!iso || typeof iso !== 'string') return null;
  const clean = iso.trim().toLowerCase();
  if (clean === 'un') return '🇺🇳';
  if (clean === 'eu') return '🇪🇺';
  if (clean.length === 2 && /^[a-z]{2}$/.test(clean)) {
    const c1 = clean.toUpperCase().charCodeAt(0) - 65 + 0x1F1E6;
    const c2 = clean.toUpperCase().charCodeAt(1) - 65 + 0x1F1E6;
    return String.fromCodePoint(c1, c2);
  }
  return null;
}

/**
 * Obtiene el emoji visual de la bandera o un fallback adecuado para selects y textos planos.
 */
export function getFlagEmoji(bandera, nombrePais = '') {
  if (!bandera && !nombrePais) return '🇺🇳';
  const str = (bandera || '').trim();
  
  // Si ya es un emoji de bandera válido
  const codePoints = Array.from(str).map(c => c.codePointAt(0));
  if (codePoints.length >= 2 && codePoints[0] >= 0x1F1E6 && codePoints[0] <= 0x1F1FF) {
    return str;
  }
  
  const iso = normalizarBandera(bandera, nombrePais);
  if (iso) {
    const emoji = isoToEmoji(iso);
    if (emoji) return emoji;
  }
  return '🌐';
}


