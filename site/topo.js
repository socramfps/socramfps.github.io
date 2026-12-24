// Animação do topo em 60 quadros por segundo, desenhada num canvas.
// Não usa <video> de propósito: o navegador de dentro do TikTok abre qualquer vídeo da página no player dele.
// Se o aparelho não tiver decodificador (WebCodecs), entra a imagem animada, que é menos fluida.
(() => {
  const FPS = 60;
  const foto = document.querySelector('.cena picture');
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData) return;

  const largo = matchMedia('(min-width: 900px)').matches;
  const cena = largo
    ? { arquivo: 'arte/topo-largo.h264', codec: 'avc1.64002a', w: 1600, h: 900 }
    : { arquivo: 'arte/topo.h264', codec: 'avc1.640020', w: 960, h: 762 };

  let canvas, ctx, decoder, partes, pedido = 0, tentativas = 0, desistiu = false;
  let fila = [], enviados = 0, recebidos = 0, relogio = 0, antes = 0, mostrou = false, naTela = true;

  const imagemAnimada = () => {
    if (desistiu) return;
    desistiu = true;
    parar();
    canvas?.remove();
    foto.querySelectorAll('source').forEach((s) => s.remove());
    const avif = document.createElement('source');
    avif.type = 'image/avif';
    avif.srcset = 'arte/topo-animado.avif';
    foto.prepend(avif);
    foto.querySelector('img').src = 'arte/topo-animado.webp';
  };

  // Cada quadro do arquivo começa com um marcador (00 00 00 01 09)
  const separar = (b) => {
    const inicios = [];
    for (let i = 0; i + 4 < b.length; i++) {
      if (b[i] === 0 && b[i + 1] === 0 && b[i + 2] === 0 && b[i + 3] === 1 && (b[i + 4] & 31) === 9) inicios.push(i);
    }
    return inicios.map((p, i) => b.subarray(p, inicios[i + 1] ?? b.length));
  };

  const ligar = () => {
    fila.forEach((q) => q.close());
    fila = []; enviados = recebidos = relogio = 0;
    decoder = new VideoDecoder({
      output: (q) => { recebidos++; fila.push(q); },
      error: () => {
        // O celular pode derrubar o decodificador quando a pessoa sai do app
        fila.forEach((q) => q.close());
        fila = []; decoder = null;
        if (++tentativas > 5) imagemAnimada();
      },
    });
    decoder.configure({ codec: cena.codec, codedWidth: cena.w, codedHeight: cena.h, optimizeForLatency: true });
  };

  const alimentar = () => {
    while (decoder && fila.length < 3 && enviados - recebidos < 12) {
      const n = enviados % partes.length;
      decoder.decode(new EncodedVideoChunk({
        type: n ? 'delta' : 'key', timestamp: Math.round(enviados * 1e6 / FPS), data: partes[n],
      }));
      enviados++;
    }
  };

  const quadro = (agora) => {
    pedido = requestAnimationFrame(quadro);
    if (!decoder) ligar();
    if (fila.length) relogio += Math.min(agora - antes, 50);
    antes = agora;
    let q;
    while (fila.length && fila[0].timestamp <= relogio * 1000 + 8000) { q?.close(); q = fila.shift(); }
    if (q) {
      ctx.drawImage(q, 0, 0, cena.w, cena.h);
      q.close();
      if (!mostrou) { mostrou = true; canvas.style.visibility = 'visible'; }
    }
    try { alimentar(); } catch { decoder = null; if (++tentativas > 5) imagemAnimada(); }
  };

  const parar = () => { cancelAnimationFrame(pedido); pedido = 0; };
  const seguir = () => {
    if (desistiu || !partes) return;
    if (naTela && !document.hidden) { if (!pedido) { antes = performance.now(); pedido = requestAnimationFrame(quadro); } }
    else parar();
  };

  const comecar = async () => {
    if (!('VideoDecoder' in window)) return imagemAnimada();
    try {
      const { supported } = await VideoDecoder.isConfigSupported({ codec: cena.codec, codedWidth: cena.w, codedHeight: cena.h });
      if (!supported) return imagemAnimada();
      const r = await fetch(cena.arquivo);
      if (!r.ok) return imagemAnimada();
      partes = separar(new Uint8Array(await r.arrayBuffer()));
    } catch { return imagemAnimada(); }
    if (!partes.length) return imagemAnimada();

    canvas = document.createElement('canvas');
    canvas.width = cena.w; canvas.height = cena.h;
    canvas.className = 'viva';
    canvas.setAttribute('aria-hidden', 'true');
    ctx = canvas.getContext('2d', { alpha: false });
    foto.after(canvas);
    new IntersectionObserver(([e]) => { naTela = e.isIntersecting; seguir(); }).observe(foto.parentElement);
    document.addEventListener('visibilitychange', seguir);
    seguir();
    // Se em 4 segundos de tela aberta nada foi desenhado, o decodificador não serve
    setTimeout(() => { if (!mostrou && pedido) imagemAnimada(); }, 4000);
  };
  comecar();
})();
