# Prueba de precisión del reconocimiento de acordes

Mide cuánto acierta el motor (`js/chords.js`) con canciones reales.

- `bench/audio/` — los audios (MP3, M4A, WAV…). **No se suben al repositorio** (derechos de autor).
- `bench/annotations/<nombre>.txt` — los acordes correctos de cada canción, una línea por cambio:
  ```
  # Sopa fría
  0:00 Lam
  0:08.2 Rem
  0:31 Do
  ```
  Notación latina o inglesa (`Do`, `Lam`, `Sol7`, `Fa#m7`, `C`, `Am`…); `N` = sin acorde.
- `bench/drafts/` — lo que detecta el motor (se genera en cada ejecución; sirve de borrador).

```bash
node bench/run.mjs            # todas las canciones
node bench/run.mjs sopa       # solo las que contengan «sopa»
```

Puntuaciones (cada 0,1 s, solo donde la referencia tiene acorde):
- **raíz**: acierta la nota del acorde;
- **mayor/menor**: raíz + mayor o menor (estándar MIREX «majmin»; Do7 cuenta como Do);
- **exacto**: el acorde tal cual.

## GuitarSet (ajuste automático)

[GuitarSet](https://zenodo.org/records/3371780) (Q. Xi, R. Bittner, J. Pauwels, X. Ye y J. P. Bello,
ISMIR 2018; licencia CC BY 4.0): 360 grabaciones reales de guitarra con los acordes, la tonalidad y
el tempo anotados. Se usan las 180 de acompañamiento, grabadas con micrófono. Los datos no se suben al
repositorio: se descargan `annotation.zip` y `audio_mono-mic.zip` de Zenodo.

```bash
node bench/guitarset.mjs <carpeta_jams> <carpeta_wav>          # medir
node bench/guitarset.mjs <carpeta_jams> <carpeta_wav> --tune   # ajustar el perfil «solo»
```

Se ajusta con los guitarristas 00–03 y se mide con 04–05, que el ajuste no ha visto.
GuitarSet no tiene bajista ni voz, así que solo ajusta el perfil «solo» (`PROFILES.solo` en
`js/chords.js`); el perfil «band» se comprueba con las pruebas sintéticas y canciones reales con banda.

| Grabaciones no vistas (04–05) | mayor/menor | raíz | tonalidad | tempo exacto |
|---|---|---|---|---|
| Antes (un solo perfil, tempo antiguo) | 62,0 % | 64,6 % | 68 % | 65 % |
| Ahora (perfiles band/solo, tempo nuevo) | 70,4 % | 72,7 % | 72 % | 78 % |

Por estilos (las 180): rock 91 %, cantautor 90 %, bossa nova 75 %, jazz 68 %, funk 55 %.

Experimentos: [Basic Pitch como detector de notas](basic-pitch.md) (no se incorpora).
