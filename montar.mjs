// Monta o site em site/index.html a partir de links.json e videos.json.
//   node montar.mjs             só monta
//   node montar.mjs --buscar    antes, procura vídeos novos no canal e troca os antigos
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = dirname(fileURLToPath(import.meta.url));
const ler = (n) => JSON.parse(readFileSync(join(raiz, n), 'utf8'));
const links = ler('links.json');
const videos = ler('videos.json');
const medidas = ler('ferramentas/titulos.json');

/* ---------- vídeos novos ---------- */

const SKIN = /\bskins?\b|minha nova|meu novo/i;
const REGRAS = {
  ultimo: { quantos: 1, serve: () => true },
  hud: { quantos: 1, serve: (t) => /\bhuds?\b/i.test(t) },
  sensi: { quantos: 1, serve: (t) => /\bsensi/i.test(t) },
  loadout: { quantos: 3, serve: (t) => /\b(loadout|combo|classe)\b/i.test(t) && !SKIN.test(t) },
  dicas: { quantos: 3, serve: (t) => /\b(dicas?|como|treinar|configura\S*|girosc\S*)\b/i.test(t) && !SKIN.test(t) && !/\bhuds?\b|\bsensi|como baixar/i.test(t) },
};

const semXml = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

// Título em espanhol para os vídeos novos. Se o tradutor falhar, o site mostra o título em português
// e tenta de novo na próxima vez. Dá para corrigir uma tradução mudando o "es" no videos.json.
async function traduzir(texto) {
  try {
    const r = await fetch(`https://api.mymemory.translated.net/get?langpair=pt-BR|es&q=${encodeURIComponent(texto)}`);
    const { responseStatus, responseData } = await r.json();
    if (+responseStatus === 200 && responseData.translatedText) return responseData.translatedText;
  } catch {}
  return undefined;
}

async function buscar() {
  const r = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${links.canal}`);
  if (!r.ok) throw new Error(`YouTube respondeu ${r.status}`);
  const novos = [...(await r.text()).matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, e]) => ({
    id: e.match(/<yt:videoId>(.*?)</)[1],
    titulo: semXml(e.match(/<title>(.*?)</)[1]),
    data: e.match(/<published>(.*?)</)[1].slice(0, 10),
    curto: e.includes('youtube.com/shorts/'),
  })).filter((v) => !v.curto && !/\bao vivo\b|\blive\b/i.test(v.titulo)).map(({ curto, ...v }) => v);

  const antes = JSON.stringify(videos);
  for (const [parte, { quantos, serve }] of Object.entries(REGRAS)) {
    const todos = new Map(videos[parte].map((v) => [v.id, v]));
    for (const v of novos) if (serve(v.titulo)) todos.set(v.id, { ...v, es: todos.get(v.id)?.es });
    const lista = [...todos.values()].sort((a, b) => b.data.localeCompare(a.data)).slice(0, quantos);
    videos[parte] = lista;
    for (const v of lista) v.es ??= await traduzir(limpar(v.titulo));
  }
  const mudou = JSON.stringify(videos) !== antes;
  if (mudou) writeFileSync(join(raiz, 'videos.json'), JSON.stringify(videos, null, 2) + '\n');
  console.log(mudou ? 'Vídeos atualizados.' : 'Nenhum vídeo novo para trocar.');
}

/* ---------- textos ---------- */

const NOMES = { hud: 'HUD', evo: 'Evo', alondra: 'Alondra', bizon: 'Bizon', uzi: 'Uzi', vox: 'Vox', scar: 'SCAR', vector: 'Vector', tiktokers: 'TikTokers', fps: 'FPS', pc: 'PC', x1: 'X1', redmagic: 'RedMagic', astra: 'Astra' };

// "O COMBO dos PRO PLAYERS no BLOOD STRIKE! 🔥 (USE...)" vira "O combo dos pro players"
function limpar(t) {
  const s = t.replace(/\([^)]*\)/g, '').replace(/[^\p{L}\p{N}\s\-+.,!?/#]/gu, '')
    .replace(/\s+(no|do|de|para jogar)\s+blood strike/gi, '').replace(/!+/g, '').replace(/\s+/g, ' ').trim()
    .split(' ').map((p) => NOMES[p.toLowerCase()] ?? (/\d/.test(p) ? p : p.toLowerCase())).join(' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MESES_ES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const mes = (d) => duas(`${MESES[+d.slice(5, 7) - 1]} de ${d.slice(0, 4)}`, `${MESES_ES[+d.slice(5, 7) - 1]} de ${d.slice(0, 4)}`);
const mesCurto = (d, lista) => `${lista[+d.slice(5, 7) - 1].slice(0, 3)}. ${d.slice(0, 4)}`;
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
// Escreve o texto nos dois idiomas; o estilo mostra só o do celular da pessoa
const duas = (pt, es) => (!es || es === pt ? pt : `<span lang="pt-BR">${pt}</span><span lang="es">${es}</span>`);
const nome = (v) => duas(esc(limpar(v.titulo)), v.es && esc(v.es));
const ver = (v) => `https://www.youtube.com/watch?v=${v.id}`;
const capa = (v, t = 'mqdefault') => `https://i.ytimg.com/vi/${v.id}/${t}.jpg`;
const fora = 'target="_blank" rel="noopener"';

/* ---------- pedaços ---------- */

const letreiro = (nome, lang = '') => {
  const [w, h] = medidas[nome];
  return `<span class="letreiro" aria-hidden="true"${lang && ` lang="${lang}"`} style="--l:url(arte/t-${nome}.webp);aspect-ratio:${w}/${h}"></span>`;
};
const titulo = (nome, pt, es = pt) => `<h2 class="t-${nome}">${medidas[`${nome}-es`] ? letreiro(nome, 'pt-BR') + letreiro(`${nome}-es`, 'es') : letreiro(nome)}<span class="so-leitor">${duas(pt, es)}</span></h2>`;

const placa = (chave, cima, fala) => {
  const v = videos[chave][0];
  return `<a class="placa placa-${chave}" href="${ver(v)}" ${fora}>
        <span class="cima">${cima}</span>${letreiro(chave)}<span class="so-leitor">${fala}: ${nome(v)}</span>
        <img src="${capa(v)}" alt="" width="320" height="180">
        <span class="quando">${duas(`Vídeo de ${mesCurto(v.data, MESES)}`, `Video de ${mesCurto(v.data, MESES_ES)}`)}</span>
      </a>`;
};
const linha = (v) => `<li><a href="${ver(v)}" ${fora}>
          <img src="${capa(v)}" alt="" width="320" height="180" loading="lazy">
          <span><strong>${nome(v)}</strong><small>${mes(v.data)}</small></span>
        </a></li>`;

const ICONES = {
  youtube: '<path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/>',
  tiktok: '<path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"/>',
  instagram: '<g fill="none" stroke="currentColor" stroke-width="2.2"><rect x="1.6" y="1.6" width="20.8" height="20.8" rx="6"/><circle cx="12" cy="12" r="5"/></g><circle cx="17.9" cy="6.1" r="1.5"/>',
  discord: '<path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.865-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.74 19.74 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.058a.082.082 0 0 0 .031.056 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.1 13.1 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.291a.074.074 0 0 1 .078-.01c3.928 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .079.009c.12.099.246.198.373.292a.077.077 0 0 1-.007.128 12.3 12.3 0 0 1-1.873.891.077.077 0 0 0-.04.107c.36.698.771 1.363 1.225 1.993a.076.076 0 0 0 .084.029 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.055c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.029zM8.02 15.331c-1.183 0-2.157-1.086-2.157-2.419s.955-2.419 2.157-2.419c1.21 0 2.176 1.095 2.157 2.419 0 1.333-.956 2.419-2.157 2.419zm7.975 0c-1.183 0-2.157-1.086-2.157-2.419s.955-2.419 2.157-2.419c1.21 0 2.176 1.095 2.157 2.419 0 1.333-.946 2.419-2.157 2.419z"/>',
  whatsapp: '<path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413z"/>',
  livepix: '<path d="M12 21.6 3.1 12.9a5.6 5.6 0 0 1 0-8 5.7 5.7 0 0 1 8 0l.9.9.9-.9a5.7 5.7 0 0 1 8 0 5.6 5.6 0 0 1 0 8z"/>',
};
const rede = (r) => `<li><a href="${esc(r.link)}" ${fora}><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${ICONES[r.icone]}</svg><span><strong>${esc(r.nome)}</strong><small>${duas(esc(r.detalhe), r.detalhe_es && esc(r.detalhe_es))}</small></span></a></li>`;

/* ---------- página ---------- */

function montar() {
  const { doacao, ouro, salve } = links;
  const ultimo = videos.ultimo[0];
  const base = links.endereco ? links.endereco.replace(/\/?$/, '/') : '';
  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<script>
// Espanhol se o celular estiver em espanhol; senão, português. ?es ou ?pt no link força o idioma.
(() => {
  const pedido = ['es', 'pt'].find((l) => new URLSearchParams(location.search).has(l));
  const doCelular = (navigator.languages || [navigator.language]).map((l) => l.slice(0, 2).toLowerCase());
  const l = pedido || doCelular.find((l) => l === 'es' || l === 'pt');
  document.documentElement.lang = l === 'es' ? 'es' : 'pt-BR';
})();
</script>
<title>Socram: HUD, sensi e loadout de Blood Strike</title>
<meta name="description" content="Meu HUD, minha sensi, loadouts e dicas de Blood Strike, sempre com o vídeo mais recente. E ouro com o cupom ${esc(ouro.cupom)}.">
<meta name="theme-color" content="#080a1c">
<meta property="og:title" content="Socram">
<meta property="og:description" content="Meu HUD, minha sensi, loadouts e dicas de Blood Strike.">
<meta property="og:image" content="${base}arte/compartilhar.jpg">
<link rel="icon" href="arte/icone.png">
<link rel="apple-touch-icon" href="arte/icone.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;700&display=swap">
<link rel="stylesheet" href="estilo.css">
</head>
<body>
<header class="cena">
  <video class="socram" poster="arte/topo.webp" src="arte/topo.mp4" muted loop playsinline preload="none" width="960" height="762" role="img" aria-label="Desenho do Socram de jaqueta preta segurando uma submetralhadora"></video>
  <h1><img src="arte/logo.webp" alt="Socram" width="760" height="334"></h1>
</header>
<main>
  <a class="doar" href="${esc(doacao.link)}" ${fora}>
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${ICONES.livepix}</svg>
    <span><strong>${duas(esc(doacao.titulo), esc(doacao.titulo_es))}</strong><small>${duas(esc(doacao.detalhe), esc(doacao.detalhe_es))}</small></span>
  </a>

  <div class="placas">
      ${placa('hud', duas('Meu', 'Mi'), 'HUD')}
      ${placa('sensi', duas('Minha', 'Mi'), duas('sensibilidade', 'sensibilidad'))}
  </div>

  <section class="ouro">
    ${titulo('ouro', 'Ouro mais barato', 'Oro más barato')}
    <p>${duas(`Compre ouro do Blood Strike na ${esc(ouro.loja)} e use o meu cupom.`, `Compra oro de Blood Strike en ${esc(ouro.loja)} y usa mi cupón.`)}</p>
    <div class="cupom">
      <code>${esc(ouro.cupom)}</code>
      <button type="button" data-cupom="${esc(ouro.cupom)}">${duas('Copiar cupom', 'Copiar cupón')}</button>
    </div>
    <a class="comprar" href="${esc(ouro.link)}" ${fora}>${duas(`Comprar na ${esc(ouro.loja)}`, `Comprar en ${esc(ouro.loja)}`)}</a>
    <span class="so-leitor" role="status"></span>
  </section>

  <section>
    ${titulo('loadout', 'Loadout')}
    <ul class="lista">
      ${videos.loadout.map(linha).join('\n      ')}
    </ul>
  </section>

  <section>
    ${titulo('dicas', 'Dicas', 'Consejos')}
    <ul class="lista">
      ${videos.dicas.map(linha).join('\n      ')}
    </ul>
  </section>

  <section>
    ${titulo('ultimo', 'Último vídeo', 'Último video')}
    <a class="ultimo" href="${ver(ultimo)}" ${fora}>
      <img src="${capa(ultimo, 'maxresdefault')}" alt="" width="1280" height="720" loading="lazy">
      <strong>${nome(ultimo)}</strong>
    </a>
  </section>

  <section>
    ${titulo('redes', 'Me acompanha', 'Sígueme')}
    <ul class="redes">
      ${links.redes.map(rede).join('\n      ')}
    </ul>
  </section>

  <footer>
    <p>${duas('Quer fechar parceria?', '¿Quieres ser patrocinador?')} <a href="mailto:${esc(links.contato)}">${esc(links.contato)}</a></p>
    <p>${duas('Salve para a', 'Saludos a')} <a href="${esc(salve.link)}" ${fora}>${esc(salve.nome)}</a>${duas(', que já fortaleceu o canal.', ', que ya apoyó al canal.')}</p>
    <p>${duas('<a href="?es" hreflang="es">Ver en español</a>', '<a href="?pt" hreflang="pt-BR">Ver em português</a>')}</p>
  </footer>
</main>
<script>
const es = document.documentElement.lang === 'es';
if (es) {
  document.title = 'Socram: HUD, sensi y loadout de Blood Strike';
  document.querySelector('.socram').setAttribute('aria-label', 'Dibujo de Socram con chaqueta negra y un subfusil en la mano');
}
// Animação do topo: só roda enquanto aparece na tela, e fica na imagem parada se a pessoa pediu menos movimento ou economia de dados
const topo = document.querySelector('.socram');
if (!matchMedia('(prefers-reduced-motion: reduce)').matches && !navigator.connection?.saveData) {
  let visivel = true;
  const tocar = () => { if (visivel) topo.play().catch(() => {}); };
  new IntersectionObserver(([e]) => { visivel = e.isIntersecting; visivel ? tocar() : topo.pause(); }).observe(topo);
  addEventListener('touchstart', tocar, { once: true, passive: true });
}
document.querySelector('[data-cupom]').addEventListener('click', async (e) => {
  const b = e.currentTarget, texto = b.dataset.cupom, antes = b.dataset.antes ??= b.innerHTML;
  let ok = false;
  try { await navigator.clipboard.writeText(texto); ok = true; } catch {
    // o navegador de dentro do TikTok às vezes bloqueia o jeito novo
    const c = document.createElement('textarea');
    c.value = texto; c.readOnly = true; c.style.cssText = 'position:fixed;opacity:0';
    document.body.append(c); c.select(); c.setSelectionRange(0, 99);
    try { ok = document.execCommand('copy'); } catch {}
    c.remove();
  }
  b.textContent = ok ? (es ? 'Cupón copiado' : 'Cupom copiado') : (es ? 'Mantén presionado el cupón' : 'Segure no cupom para copiar');
  document.querySelector('[role=status]').textContent = b.textContent;
  setTimeout(() => { b.innerHTML = antes; }, 2500);
});
</script>
</body>
</html>
`;
  writeFileSync(join(raiz, 'site', 'index.html'), html);
  console.log('Site montado em site/index.html');
}

if (process.argv.includes('--buscar')) {
  try { await buscar(); } catch (e) { console.error('Não deu para buscar vídeos novos, mantive os atuais:', e.message); }
}
montar();
