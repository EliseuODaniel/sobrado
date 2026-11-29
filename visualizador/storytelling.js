import * as THREE from 'three';

function easeInOutCubic(t) {
  const x = THREE.MathUtils.clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function createStoryAndTour({
  getCamera,
  getControls,
  setCamera,
  setInsideRoomMode,
  getPresets,
  goToPreset,
  resetToStart,
  setLightingMode,
  setArrangement,
  setRenovateMode,
  applyStylePreset,
  toggleParkingCars,
  switchVariant,
  getVariant,
  requestFrame,
  showToast,
}) {
  // Elementos do Tour silencioso e lento
  const tourBtn = document.querySelector('#mode-tour');
  const tourPill = document.querySelector('#tour-pill');
  const tourTitle = document.querySelector('#tour-title');
  const tourStep = document.querySelector('#tour-step');
  const tourPrev = document.querySelector('#tour-prev');
  const tourPlayPause = document.querySelector('#tour-play-pause');
  const tourNext = document.querySelector('#tour-next');
  const tourExit = document.querySelector('#tour-exit');

  // Elementos do Storytelling interativo
  const storyBtn = document.querySelector('#story-toggle');
  const storyCard = document.querySelector('#story-card');
  const storyBadge = document.querySelector('#story-badge');
  const storyTitle = document.querySelector('#story-title');
  const storyBody = document.querySelector('#story-body');
  const storyActions = document.querySelector('#story-actions');
  const storyDots = document.querySelector('#story-dots');
  const storyPrev = document.querySelector('#story-prev');
  const storyNext = document.querySelector('#story-next');
  const storyClose = document.querySelector('#story-close');

  // Banner discreto de boas-vindas na primeira visita
  const welcomePill = document.querySelector('#story-welcome');
  const welcomeStart = document.querySelector('#story-welcome-start');
  const welcomeSkip = document.querySelector('#story-welcome-skip');

  // ---------- 1. Transição suave de câmera (flyTo) ----------
  let activeFlight = null;

  function cancelFlight() {
    if (activeFlight?.rafId) cancelAnimationFrame(activeFlight.rafId);
    activeFlight = null;
  }

  function flyTo(endPos, endTarget, { durationMs = 1900, insideRoom = false, onComplete = null } = {}) {
    cancelFlight();
    const cam = getCamera();
    const controls = getControls();
    if (!cam || !controls) return;

    const startPos = cam.position.clone();
    const startTarget = controls.target.clone();
    const destPos = endPos.clone();
    // Se estamos entrando em um cômodo, aproximamos o pivô (0.18 m em Drone/Órbita ou 2.2 m no modo Eixo)
    let destTarget = endTarget.clone();
    if (insideRoom) {
      const dir = endTarget.clone().sub(destPos);
      if (dir.lengthSq() > 1e-5) {
        dir.normalize();
        const pivotDist = controls.mouseButtons?.LEFT === THREE.MOUSE.PAN ? 2.2 : 0.18;
        destTarget = destPos.clone().addScaledVector(dir, pivotDist);
      }
    }

    const startTime = performance.now();
    const step = (now) => {
      if (!activeFlight) return;
      const t = Math.min(1, (now - startTime) / Math.max(150, durationMs));
      const e = easeInOutCubic(t);
      const p = startPos.clone().lerp(destPos, e);
      const tgt = startTarget.clone().lerp(destTarget, e);
      setCamera(p, tgt);
      if (t < 1) {
        activeFlight.rafId = requestAnimationFrame(step);
      } else {
        activeFlight = null;
        setInsideRoomMode(insideRoom);
        setCamera(destPos, destTarget);
        onComplete?.();
      }
    };

    setInsideRoomMode(false);
    activeFlight = { rafId: requestAnimationFrame(step) };
  }

  // ---------- 2. Tour Guiado Lento e Silencioso ----------
  let tourActive = false;
  let tourPaused = false;
  let tourIndex = 0;
  let tourStops = [];
  let tourHoldTimer = null;

  function buildTourStops() {
    const presets = getPresets() ?? [];
    const preferredIds = ['fachada-frontal', 'sala-foto', 'cozinha', 'bar', 'suite', 'quarto-frente', 'banheiro-social'];
    const stops = [];
    for (const id of preferredIds) {
      const found = presets.find((p) => p.id === id);
      if (found) stops.push(found);
    }
    if (stops.length < 3) {
      for (const p of presets) {
        if (!stops.includes(p)) stops.push(p);
        if (stops.length >= 6) break;
      }
    }
    stops.push({ id: '__overview__', label: 'Vista geral do Sobrado', section: 'Exterior', isOverview: true });
    return stops;
  }

  function clearTourTimer() {
    if (tourHoldTimer) {
      clearTimeout(tourHoldTimer);
      tourHoldTimer = null;
    }
  }

  function updateTourUI() {
    if (!tourPill) return;
    tourPill.hidden = !tourActive;
    tourBtn?.setAttribute('aria-pressed', String(tourActive));
    if (!tourActive) return;
    const stop = tourStops[tourIndex];
    if (tourTitle) tourTitle.textContent = stop?.label ?? 'Tour guiado';
    if (tourStep) tourStep.textContent = `${tourIndex + 1} / ${tourStops.length}`;
    if (tourPlayPause) tourPlayPause.textContent = tourPaused ? '▶ Continuar' : '⏸ Pausar';
  }

  function visitTourStop(idx) {
    clearTourTimer();
    if (!tourStops.length) return;
    tourIndex = ((idx % tourStops.length) + tourStops.length) % tourStops.length;
    updateTourUI();

    const stop = tourStops[tourIndex];
    const scheduleNext = () => {
      if (!tourActive || tourPaused) return;
      // Pausa calma de 5,5 s em cada ambiente para o usuário apreciar ou girar a câmera livremente
      tourHoldTimer = setTimeout(() => {
        if (tourActive && !tourPaused) visitTourStop(tourIndex + 1);
      }, 5500);
    };

    if (stop.isOverview) {
      resetToStart({ durationMs: 3600, onComplete: scheduleNext });
    } else {
      goToPreset(stop, { durationMs: 4000, onComplete: scheduleNext });
    }
  }

  function startTour() {
    closeStory({ silent: true });
    tourStops = buildTourStops();
    if (!tourStops.length) return;
    tourActive = true;
    tourPaused = false;
    setArrangement('3d');
    visitTourStop(0);
    showToast('Tour guiado lento iniciado — arraste a qualquer momento para olhar ao redor');
  }

  function stopTour({ silent = false } = {}) {
    if (!tourActive) return;
    clearTourTimer();
    cancelFlight();
    tourActive = false;
    tourPaused = false;
    updateTourUI();
    if (!silent) showToast('Tour encerrado');
  }

  function pauseTourOnDrag() {
    cancelFlight();
    if (tourActive && !tourPaused) {
      clearTourTimer();
      tourPaused = true;
      updateTourUI();
    }
  }

  tourBtn?.addEventListener('click', () => {
    if (tourActive) stopTour();
    else startTour();
  });
  tourPrev?.addEventListener('click', () => {
    if (!tourActive) return;
    visitTourStop(tourIndex - 1);
  });
  tourNext?.addEventListener('click', () => {
    if (!tourActive) return;
    visitTourStop(tourIndex + 1);
  });
  tourPlayPause?.addEventListener('click', () => {
    if (!tourActive) return;
    tourPaused = !tourPaused;
    updateTourUI();
    if (!tourPaused) {
      clearTourTimer();
      tourHoldTimer = setTimeout(() => {
        if (tourActive && !tourPaused) visitTourStop(tourIndex + 1);
      }, 2200);
    } else {
      clearTourTimer();
      cancelFlight();
    }
  });
  tourExit?.addEventListener('click', () => stopTour());

  // ---------- 3. Storytelling Interativo (6 capítulos guiados) ----------
  let storyOpen = false;
  let storyIdx = 0;

  const CHAPTERS = [
    {
      badge: 'Capítulo 1 · Visão Geral',
      title: 'Bem-vindo ao seu Sobrado em 3D',
      body: 'Esta é a reconstrução realista baseada nas fotos e plantas oficiais. Na frente você já vê as 2 vagas medidas em escala real — incluindo seu Sandero 1.0 2018. Sempre que quiser voltar aqui, clique em ↺ Início no topo.',
      enter: () => {
        setArrangement('3d');
        setLightingMode('day');
        setRenovateMode(false, { silent: true });
        resetToStart({ durationMs: 2200 });
      },
      actions: [
        { label: 'Mostrar / ocultar carros', run: () => toggleParkingCars() },
      ],
    },
    {
      badge: 'Capítulo 2 · Cômodos em 360°',
      title: 'Entre em qualquer cômodo e olhe ao redor',
      body: 'Na lista de Cômodos à direita, basta escolher um ambiente — como a Cozinha. A câmera navega suavemente até lá dentro e você pode arrastar o mouse para girar 360° sem sair do cômodo.',
      enter: () => {
        setArrangement('3d');
        const p = (getPresets() ?? []).find((x) => x.id === 'cozinha') ?? (getPresets() ?? [])[1];
        if (p) goToPreset(p, { durationMs: 2400 });
      },
      actions: [
        {
          label: 'Ir para a Sala',
          run: () => {
            const p = (getPresets() ?? []).find((x) => x.id === 'sala-foto');
            if (p) goToPreset(p, { durationMs: 2200 });
          },
        },
        {
          label: 'Ir para a Suíte',
          run: () => {
            const p = (getPresets() ?? []).find((x) => x.id === 'suite');
            if (p) goToPreset(p, { durationMs: 2200 });
          },
        },
      ],
    },
    {
      badge: 'Capítulo 3 · Personalização',
      title: 'Mude paredes, pisos, estilos e móveis',
      body: 'Com Personalizar ativo, clique direto em qualquer parede, piso ou armário no 3D — ou digite um pedido na barra inferior (ex.: "paredes verde sálvia e piso nogueira"). Tudo pode ser desfeito em ↶.',
      enter: () => {
        setArrangement('3d');
        const p = (getPresets() ?? []).find((x) => x.id === 'sala-foto');
        if (p) goToPreset(p, { durationMs: 2200 });
        setRenovateMode(true, { silent: true });
      },
      actions: [
        { label: 'Estilo Minimalista quente', run: () => applyStylePreset('warm-minimal') },
        { label: 'Estilo Mid-Century', run: () => applyStylePreset('mid-century') },
        { label: 'Restaurar original', run: () => applyStylePreset('original') },
      ],
    },
    {
      badge: 'Capítulo 4 · Iluminação Realista',
      title: 'Dia, Crepúsculo e Noite',
      body: 'Alterne a atmosfera com céu físico, sombras suaves, reflexos no porcelanato e luminárias internas acesas. No Crepúsculo, o sol baixo dourado destaca os volumes e a marcenaria.',
      enter: () => {
        setArrangement('3d');
        setRenovateMode(false, { silent: true });
        setLightingMode('dusk');
        const p = (getPresets() ?? []).find((x) => x.id === 'sala-foto');
        if (p) goToPreset(p, { durationMs: 2200 });
      },
      actions: [
        { label: 'Dia', run: () => setLightingMode('day') },
        { label: 'Crepúsculo', run: () => setLightingMode('dusk') },
        { label: 'Noite', run: () => setLightingMode('night') },
      ],
    },
    {
      badge: 'Capítulo 5 · 4 Versões da Casa',
      title: 'Compare Atual, Industrial, Ático e Estrutural',
      body: 'No seletor Maquete do topo você alterna mantendo a câmera entre a Casa atual, a proposta Industrial, o estudo de Ático e a visão Estrutural com elétrica e hidráulica filtráveis.',
      enter: () => {
        setArrangement('3d');
        setLightingMode('day');
        resetToStart({ durationMs: 2200 });
      },
      actions: [
        {
          label: 'Ver versão Industrial',
          run: () => { if (getVariant() !== 'industrial') switchVariant('industrial'); },
        },
        {
          label: 'Voltar p/ Casa atual',
          run: () => { if (getVariant() !== 'atual') switchVariant('atual'); },
        },
      ],
    },
    {
      badge: 'Capítulo 6 · Planta & Medidas',
      title: 'Planta 2D em escala, móveis e trena',
      body: 'Use a aba Planta para ver o desenho técnico em escala lado a lado com o 3D, testar novos móveis e medir qualquer distância real na ferramenta Medir. Agora a casa é toda sua!',
      enter: () => {
        setArrangement('dupla');
      },
      actions: [
        { label: 'Voltar para 3D tela cheia', run: () => setArrangement('3d') },
      ],
    },
  ];

  function renderStory() {
    if (!storyCard) return;
    storyCard.hidden = !storyOpen;
    storyBtn?.setAttribute('aria-pressed', String(storyOpen));
    if (!storyOpen) return;

    const ch = CHAPTERS[storyIdx];
    storyBadge.textContent = ch.badge;
    storyTitle.textContent = ch.title;
    storyBody.textContent = ch.body;

    storyActions.innerHTML = '';
    for (const act of ch.actions ?? []) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'story-try-btn';
      b.textContent = act.label;
      b.addEventListener('click', act.run);
      storyActions.append(b);
    }

    storyDots.innerHTML = '';
    CHAPTERS.forEach((_, i) => {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'story-dot';
      dot.setAttribute('aria-label', `Capítulo ${i + 1}`);
      if (i === storyIdx) dot.dataset.active = 'true';
      dot.addEventListener('click', () => goToChapter(i));
      storyDots.append(dot);
    });

    storyPrev.disabled = storyIdx === 0;
    storyNext.textContent = storyIdx === CHAPTERS.length - 1 ? 'Concluir ✓' : 'Próximo ›';
  }

  function goToChapter(idx) {
    storyIdx = THREE.MathUtils.clamp(idx, 0, CHAPTERS.length - 1);
    renderStory();
    CHAPTERS[storyIdx].enter?.();
  }

  function startStory() {
    stopTour({ silent: true });
    if (welcomePill) welcomePill.hidden = true;
    try { localStorage.setItem('sobrado.story.seen', '1'); } catch {}
    storyOpen = true;
    goToChapter(0);
  }

  function closeStory({ silent = false } = {}) {
    if (!storyOpen) return;
    storyOpen = false;
    renderStory();
    if (!silent) showToast('Você pode reabrir o guia em "História" no topo');
  }

  storyBtn?.addEventListener('click', () => {
    if (storyOpen) closeStory();
    else startStory();
  });
  storyPrev?.addEventListener('click', () => goToChapter(storyIdx - 1));
  storyNext?.addEventListener('click', () => {
    if (storyIdx >= CHAPTERS.length - 1) {
      closeStory({ silent: true });
      setArrangement('3d');
      resetToStart({ durationMs: 1800 });
      showToast('Exploração livre ativada!');
    } else {
      goToChapter(storyIdx + 1);
    }
  });
  storyClose?.addEventListener('click', () => closeStory());

  welcomeStart?.addEventListener('click', startStory);
  welcomeSkip?.addEventListener('click', () => {
    if (welcomePill) welcomePill.hidden = true;
    try { localStorage.setItem('sobrado.story.seen', '1'); } catch {}
  });

  function maybeShowWelcome() {
    if (!welcomePill) return;
    try {
      if (localStorage.getItem('sobrado.story.seen') === '1') return;
    } catch {}
    welcomePill.hidden = false;
  }

  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (tourActive) stopTour();
      if (storyOpen) closeStory();
    }
  });

  return {
    flyTo,
    cancelFlight,
    startTour,
    stopTour,
    isTourActive: () => tourActive,
    pauseTourOnDrag,
    startStory,
    closeStory,
    isStoryOpen: () => storyOpen,
    maybeShowWelcome,
    requestFrame,
  };
}
