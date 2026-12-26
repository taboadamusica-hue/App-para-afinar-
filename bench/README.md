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
