# Experimento: Basic Pitch como detector de notas

[Basic Pitch](https://github.com/spotify/basic-pitch-ts) (Spotify, Apache 2.0, modelo de 0,9 MB +
TensorFlow.js) da la probabilidad de cada una de las 88 notas ~86 veces por segundo. Se probó como
sustituto o complemento del detector de notas espectral del motor; el resto (pulsos, decisión de
acordes, tonalidad) es el mismo. `decodeFeatures` acepta para ello `noteFrames`/`noteHop`.

Medido con las 60 grabaciones de acompañamiento de los guitarristas 04–05 de GuitarSet
(las que no se usaron para ajustar el motor):

| Variante | mayor/menor | raíz |
|---|---|---|
| Motor actual (espectral) | 70,4 % | 72,7 % |
| Basic Pitch, probabilidades tal cual | 57,2 % | 63,7 % |
| Basic Pitch, notas activas (> 0,3) | 65,4 % | 69,0 % |
| Mezcla de croma: 30 % Basic Pitch | 71,1 % | 73,3 % |
| Mezcla de croma: 60 % Basic Pitch | 71,2 % | 74,1 % |

Por estilos (motor → mezcla 60 %): bossa 64 → 68, funk 35 → 36, jazz 62 → 61, rock 90 → 88,
cantautor 94 → 95.

**Conclusión: no se incorpora.** La mejora es inferior a 1 punto y probablemente optimista
(Basic Pitch se entrenó en parte con GuitarSet), a cambio de varios MB de TensorFlow.js y un
análisis mucho más lento en el móvil (en CPU sin aceleración, ~1,8 s por segundo de audio).
Los errores que quedan (funk y jazz) son de elección de acorde con extensiones, no de oír las notas.
