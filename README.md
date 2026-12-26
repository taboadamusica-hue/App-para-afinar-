# MUSIC MAN 🎤🎸

Tu músico de bolsillo: **profesor de canto**, **afinador de guitarra**, **reconocimiento de acordes**, **metrónomo** y **analizador de espectro** en una app web que funciona en el móvil (y se instala como app).

## Qué hace

### Canto (profesor de canto)
- **Tesitura**: elige tu tipo de voz (bajo, bajo-barítono, barítono, tenor, contratenor, contralto, mezzosoprano, soprano) o haz la **prueba de rango** y te la sugiere. Te recomienda una zona cómoda para trabajar a diario y tu extensión, la marca en el rollo de notas, ajusta los ejercicios a tu rango y avisa en el informe si una canción se sale.
- **Afinar voz**: nota, cents y curva de tono en tiempo real, con tonalidad y escala de referencia.
- **Canciones**: crea canciones y graba tomas. Cada toma genera un informe: vista tipo Melodyne (bloques de nota coloreados por desafinación + curva, sincronizada con el audio), afinación, tendencia alta/baja, estabilidad, vibrato, rango, notas difíciles, **tono de voz** (brillo, aire, dinámica) y **emoción** estimada, con consejos.
- **Entrenar**: nota sostenida, nota al azar, escalas mayor/menor y arpegio con referencia sonora (vale cualquier octava).

### Guitarra
- Afinador cromático con detección automática de la cuerda, o fijando una cuerda (suena su nota de referencia).
- Afinaciones: estándar, Drop D, medio tono y un tono abajo, Drop C, DADGAD, Open G, Open D y Open E.
- Marca cada cuerda como afinada tras medio segundo dentro de ±4 cents.

### Acordes
- **Tocar**: toca o canta y muestra el acorde que suena, con su posición de guitarra o piano y el historial.
- **Escuchar**: pon una canción sonando cerca del móvil; el micro la escucha y te dice el acorde en cada momento y la tonalidad. Al parar, analiza la grabación entera con más precisión y la guarda para reproducirla con sus acordes.
- **Archivo**: elige un archivo de audio del móvil y obtén sus acordes en el tiempo, la tonalidad y el tempo (BPM). Reproductor con acorde actual y siguiente, línea de acordes a escala con un cabezal que avanza con la música (desplazable con el dedo, la rueda o arrastrando; toca para saltar), cambio de tono, cejilla (muestra las formas a tocar), velocidad lenta sin cambiar el tono, bucle de un tramo y todos los acordes de la canción con su diagrama. Se guardan en una biblioteca.
- Reconoce mayores, menores, séptimas, maj7, m7, sus2, sus4, disminuidos (dim, dim7 y semidisminuido m7♭5) y aumentados.
- Estabilidad: cada acorde se mantiene un tiempo mínimo y solo cambia cuando el nuevo gana con claridad; los cambios de matiz (Lam → Lam7) corrigen el acorde en vez de sumar otro. Si duda, muestra la alternativa.
- Al analizar canciones decide por pulsos (los arpegios cuentan como acorde y las notas de la melodía no lo cambian) y usa la nota más grave como pista de la raíz aunque no haya bajo. Las canciones analizadas con una versión anterior ofrecen «Volver a analizar».
- Compensa grabaciones que no están afinadas a La 440 y deduce la tonalidad también por los acordes (tónica, dominante). Todo se analiza en el propio dispositivo.

### Metrónomo
- 30–300 BPM con deslizador, ±1 (mantener pulsado para ir rápido), tap tempo y ½ · 2×; nombre del tempo (Andante, Allegro…).
- Compases 2/4, 3/4, 4/4, 5/4, 6/8, 7/8, 9/8 y 12/8; subdivisión en corcheas, tresillos o semicorcheas; 4 sonidos y volumen.
- Toca cada pulso para hacerlo fuerte, normal o silencio. Los pulsos se iluminan sincronizados con el sonido.
- Entrenamiento: subir la velocidad sola (p. ej. +5 BPM cada 4 compases hasta 140) y compases en silencio para el pulso interno.
- Temporización sobre el reloj de audio (sin desfases), sigue sonando al cambiar de pestaña y mantiene la pantalla encendida.

### Espectro
- Espectro en tiempo real (FFT de 8192 puntos, eje de frecuencia logarítmico) con retención de picos, tono fundamental y armónicos marcados.
- Espectrograma en cascada, tres rangos (voz, graves, completo) y botón para congelar.

### Progreso
- Racha de días, minutos, evolución de la puntuación y de los cents, mejora por canción y rango vocal. Ajustes y copia de seguridad.

Todo se guarda solo en el dispositivo (IndexedDB).

## Captación fluida

El tono se mide ~83 veces por segundo y pasa por un seguimiento (`js/tracker.js`) que:
- suaviza con un filtro *One Euro* (quieto cuando la nota está quieta, ágil cuando se mueve);
- se asienta en menos de 100 ms al cambiar de nota;
- corrige saltos de octava falsos y lecturas aisladas;
- mantiene la nota en microcortes, con un umbral de ruido con histéresis para no cortar finales de frase.

## Cómo usarla

Necesita HTTPS o `localhost` para el micrófono:

```bash
npm start   # http://localhost:8080
npm test    # pruebas del detector, el seguimiento y el análisis
npm run version:bump   # antes de publicar: nueva versión en CSS, JS y caché
```

Cada publicación debe subir la versión (`npm run version:bump`): pone `?v=N` en la hoja de estilos, en todos los módulos y en la caché del modo sin conexión, para que el navegador nunca mezcle archivos de versiones distintas.

Publicada con GitHub Pages: https://taboadamusica-hue.github.io/App-para-afinar-/

## App de iOS (App Store)

La app está empaquetada para iPhone con Capacitor (`ios/`). Guía completa de publicación, con los textos de la ficha: **[APP_STORE.md](APP_STORE.md)**.

```bash
npm run ios:sync   # copia la app web a www/ y la sincroniza con el proyecto de iOS
npm run ios:open   # abre el proyecto en Xcode (en un Mac)
```

Sin Mac: GitHub → Actions → **iOS** compila la app y, con los secretos de App Store Connect, la sube a TestFlight.

## Código

- `js/pitch.js` — detector de tono YIN, notas, escalas y afinaciones de guitarra.
- `js/tracker.js` — seguimiento fluido del tono.
- `js/analysis.js` — análisis de tomas: afinación, vibrato, timbre y emoción.
- `js/audio.js` — micrófono, grabación, tonos de referencia y analizador de espectro.
- `js/draw.js` — rollo de piano, gráficas, espectro y espectrograma.
- `js/fft.js`, `js/chords.js` — FFT, cromagrama, reconocimiento de acordes (plantillas + Viterbi), tonalidad y tempo.
- `js/metronome.js`, `js/metroview.js` — metrónomo (programación precisa con Web Audio) y su pantalla.
- `js/native.js` — integración nativa (vibración, ajustes de la app de iOS).
- `js/chordshapes.js`, `js/chordsview.js` — diagramas de guitarra y piano, y la pantalla Acordes.
- `js/app.js` — interfaz.

> La emoción es una estimación heurística (volumen, timbre, ritmo, contorno melódico y escala): orientación, no juicio absoluto.

## Créditos

El reconocimiento de acordes se ha ajustado y medido con [GuitarSet](https://zenodo.org/records/3371780) (Xi et al., ISMIR 2018, CC BY 4.0).
