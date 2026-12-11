// Vídeo «Vera en un minuto» (estilos en video.css). Sin autoplay: la carátula espera a que la pulses.
const fig = document.querySelector('[data-vid]');
if (fig) {
  const video = fig.querySelector('video');
  const cta = document.querySelector('[data-vid-cta]');   // el «Comprar Vera» de debajo del vídeo

  // Al pulsar la carátula (o su píldora) entran los controles nativos y a partir de ahí mandan ellos.
  const pill = fig.querySelector('.vid-play');
  const play = () => {
    const viaPill = document.activeElement === pill;   // p. ej. con teclado: el foco pasa al vídeo
    fig.classList.add('on');
    video.controls = true;
    if (viaPill) video.focus({ preventScroll: true });
    video.play()?.catch(() => {});   // si el navegador no deja, los controles ya están a la vista
  };
  fig.addEventListener('click', () => { if (!fig.classList.contains('on')) play(); });

  // Al acabar se queda el último fotograma (el presentador señala hacia abajo) y el botón de
  // compra da un pequeño bote.
  video.addEventListener('ended', () => cta?.classList.add('vid-nudge'));
  cta?.addEventListener('animationend', () => cta.classList.remove('vid-nudge'));
}
