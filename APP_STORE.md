# Publicar MUSIC MAN en la App Store

Guía paso a paso y textos listos para copiar. La parte técnica ya está preparada en el repositorio.

## Lo que ya está hecho

- **Proyecto de iOS** (`ios/`), hecho con Capacitor. Envuelve la app web en una app nativa e instala sus dependencias con Swift Package Manager, así que no hace falta CocoaPods.
  - Identificador de la app: `com.taboadamusica.musicman`. Puedes cambiarlo en Xcode antes de la primera subida; después ya no se puede cambiar.
  - Solo iPhone, solo en vertical, modo oscuro, iOS 16 o posterior.
  - Permiso de micrófono con su explicación en español.
  - Declarado que la app no usa cifrado propio, así que no te preguntará por la exportación en cada subida.
- **Icono «Onda M»** de 1024×1024 sin transparencia y **pantalla de arranque**.
- **Toques nativos:**
  - vibración al afinar una cuerda, al grabar, en el Tap del metrónomo y al terminar la prueba de rango;
  - sin el rebote elástico de las webs ni los menús de copiar.
- **Política de privacidad y ayuda**, enlazadas desde Progreso → Ajustes:
  - https://taboadamusica-hue.github.io/App-para-afinar-/privacy.html
  - https://taboadamusica-hue.github.io/App-para-afinar-/support.html
- **Capturas** para la App Store en `appstore/screenshots/`, a 1290×2796 (iPhone de 6,7"; Apple las acepta para el hueco de pantalla grande).
- **Compilación automática** en un Mac de GitHub: `.github/workflows/ios.yml`.

## Paso 1: Cuenta de desarrollador

1. Date de alta en el **Apple Developer Program**: developer.apple.com/programs (99 € al año). La activación puede tardar uno o dos días.
2. En **App Store Connect** (appstoreconnect.apple.com) → Apps → **+ → Nueva app**:
   - Plataforma: iOS
   - Nombre: ver «Textos de la ficha» (antes, lee el aviso sobre el nombre)
   - Idioma principal: Español (España)
   - ID de paquete: `com.taboadamusica.musicman`. Si no aparece en la lista, créalo antes en developer.apple.com → Certificates, IDs & Profiles → Identifiers.
   - SKU: `musicman-ios`

## Paso 2: Compilar y subir la app

### Opción A: con un Mac

1. Instala **Xcode** desde la Mac App Store y **Node.js 24**.
2. En la carpeta del proyecto:
   ```bash
   npm ci
   npm run ios:sync
   npm run ios:open
   ```
3. En Xcode, abre el target **App** → *Signing & Capabilities* → elige tu **Team**.
4. Menú **Product → Archive**. Cuando termine, pulsa **Distribute App → App Store Connect → Upload**.

### Opción B: sin Mac, con GitHub Actions

1. En App Store Connect → Usuarios y acceso → **Integraciones → Claves de API de App Store Connect**, crea una clave con acceso **App Manager**. Anota el **Key ID** y el **Issuer ID**, y descarga el archivo `AuthKey_XXXX.p8`. Solo se puede descargar una vez.
2. En GitHub, en el repositorio → Settings → Secrets and variables → **Actions**, crea estos secretos:
   - `APPLE_TEAM_ID`: tu Team ID (developer.apple.com → Membership).
   - `ASC_KEY_ID` y `ASC_ISSUER_ID`.
   - `ASC_KEY_P8_BASE64`: el contenido del `.p8` en base64. En un Mac: `base64 -i AuthKey_XXXX.p8 | pbcopy`. En Windows (PowerShell): `[Convert]::ToBase64String([IO.File]::ReadAllBytes("AuthKey_XXXX.p8")) | Set-Clipboard`.
3. En GitHub → **Actions → iOS → Run workflow**:
   - sin marcar nada, solo comprueba que compila;
   - marcando **«Firmar y subir a TestFlight»**, la sube a App Store Connect.

## Paso 3: Probar con TestFlight

Unos minutos después de subirla, la versión aparece en App Store Connect → **TestFlight**. Instala la app **TestFlight** en tu iPhone y añádete como probador interno. Prueba sobre todo con tu voz y tu guitarra:
- el micrófono;
- el metrónomo con el interruptor de silencio puesto;
- el análisis de una canción desde la app Archivos.

## Paso 4: Rellenar la ficha y enviar a revisión

En App Store Connect → tu app → versión 1.0, copia los textos de abajo y sube las capturas de `appstore/screenshots/`. Después elige la versión de TestFlight y pulsa **Enviar para revisión**. Apple suele tardar entre uno y tres días.

---

## Textos de la ficha

### ⚠️ Antes de elegir el nombre
**«Music Man» es una marca conocida de guitarras y bajos (Ernie Ball Music Man).** Una app de afinador con ese nombre puede ser rechazada por Apple o recibir una reclamación de marca. Además, el nombre de la App Store tiene que ser único. Recomendación:
- usar un nombre distinto, o como mínimo uno compuesto que no se confunda con la marca;
- comprobarlo antes en la App Store y en la oficina de marcas (OEPM o EUIPO).

Propuesta, si mantienes el nombre: **MUSIC MAN: Afinador y Canto** (27/30 caracteres).

| Campo | Texto | Límite |
|---|---|---|
| **Subtítulo** | Afinador, acordes y metrónomo | 29/30 |
| **Palabras clave** | `afinador,guitarra,cantar,voz,acordes,metronomo,tuner,afinar,escalas,vocal,tempo,bpm,cejilla,tono` | 96/100 |
| **Texto promocional** | Afina tu voz y tu guitarra, saca los acordes de tus canciones y practica con metrónomo. Todo en tu iPhone, sin cuentas y sin enviar nada a internet. | 148/170 |
| **Categoría principal** | Música | |
| **Categoría secundaria** | Educación | |
| **Clasificación por edad** | 4+ (responde «No» a todo el cuestionario) | |
| **Precio** | Gratis, o el que decidas | |
| **URL de soporte** | https://taboadamusica-hue.github.io/App-para-afinar-/support.html | |
| **URL de privacidad** | https://taboadamusica-hue.github.io/App-para-afinar-/privacy.html | |
| **Copyright** | 2026 «tu nombre o el de tu marca» | |

### Descripción

```
Tu músico de bolsillo: profesor de canto, afinador de guitarra, acordes, metrónomo y analizador de espectro en una sola app.

PROFESOR DE CANTO
• Afinador de voz en tiempo real, fluido y preciso, con la curva de tu tono.
• Elige tu tesitura (de bajo a soprano) o haz la prueba de rango y te recomendamos en qué notas trabajar.
• Graba tus canciones y recibe un informe de cada toma: afinación, tendencia alta o baja, estabilidad, vibrato, notas difíciles, tono de voz y la emoción que transmites, con consejos para mejorar.
• Vista de notas tipo estudio: cada nota coloreada según lo afinada que está, sincronizada con tu grabación.
• Ejercicios: nota sostenida, escalas y arpegios con nota de referencia.
• Sigue tu progreso: racha de días, evolución y mejora por canción.

AFINADOR DE GUITARRA
• Detecta la cuerda automáticamente y te dice si apretar o aflojar.
• 9 afinaciones: estándar, Drop D, Drop C, medio tono abajo, DADGAD, Open G y más.

ACORDES
• En vivo: toca o canta y verás el acorde con su posición de guitarra o piano.
• Pon una canción y el micro te dice qué acorde suena en cada momento.
• Analiza una canción de tu iPhone: acordes en el tiempo, tonalidad y tempo.
• Cambia el tono, pon cejilla, baja la velocidad y repite tramos para aprenderla.

METRÓNOMO
• De 30 a 300 BPM, tap tempo, compases de 2/4 a 12/8 y subdivisiones.
• Acentos por pulso, subida de velocidad automática y compases en silencio.

ESPECTRO
• Espectro en tiempo real con armónicos y espectrograma.

PRIVADA DE VERDAD
Sin cuentas, sin anuncios y sin rastreo. Todo se analiza y se guarda en tu iPhone.
```

### Privacidad de la app (las «etiquetas nutricionales»)
En App Store Connect → **Privacidad de la app** → «¿Recopilas datos?» → **No, no recopilamos datos de esta app**.

### Notas para el equipo de revisión de Apple
```
MUSIC MAN is a music practice tool. The microphone is used to detect pitch, chords and tempo in real time; all audio is processed on-device and nothing is sent to any server. No account or login is needed.

How to test:
1. "Canto" tab: tap "Activar micro" (top right) and sing or play a note to see the tuner.
2. "Guitarra" tab: play an open string; the app identifies it and shows how to tune it.
3. "Acordes" tab → "Canción": pick any audio file from Files to see its chords, key and tempo.
4. "Metrónomo" tab: tap the play button.
```

## Para próximas versiones

1. Haz los cambios en la app web, como hasta ahora.
2. `npm run ios:sync`, o lanza el flujo de GitHub, que ya lo hace.
3. Sube el número de versión en Xcode (`MARKETING_VERSION`) para cada versión nueva en la tienda. El número de compilación lo pone solo el flujo de GitHub.
