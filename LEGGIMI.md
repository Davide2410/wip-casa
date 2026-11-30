# Turni di casa

Un sito per i turni di pulizia delle stanze comuni. Ognuno lo apre dal proprio telefono e i dati restano sincronizzati tra tutti i dispositivi in tempo reale.

- **Sito**: GitHub Pages, gratis
- **Dati**: Firebase Firestore, gratis. Il piano Spark basta e avanza per 4 persone.

## File

| File | Cosa fa |
|---|---|
| `index.html` | La pagina |
| `style.css` | La grafica |
| `app.js` | Tutta la logica: turni, classifica, sincronizzazione |
| `firebase-config.js` | **Da compilare**: la configurazione del vostro progetto Firebase |
| `firestore.rules` | Le regole di sicurezza da incollare in Firebase |
| `manifest.webmanifest`, `icon*.png`, `icon.svg` | Servono per installarlo sul telefono come un'app |

## 1. Crea il database su Firebase (circa 5 minuti)

1. Vai su <https://console.firebase.google.com> e accedi con un account Google.
2. Clicca **Crea un progetto** (o "Aggiungi progetto"), dagli un nome tipo `turni-casa` e disattiva Google Analytics, che non serve.
3. Nel menu a sinistra apri **Build → Firestore Database** e clicca **Crea database**.
   - Come posizione scegli una in Europa, ad esempio `eur3` o `europe-west`.
   - Come modalità scegli **produzione**.
4. Apri la scheda **Regole**, cancella tutto, incolla il contenuto di `firestore.rules` e clicca **Pubblica**.
5. Torna alla home del progetto, clicca l'icona **Web `</>`** per aggiungere un'app web e registrala con un nome qualsiasi. Firebase Hosting non serve.
6. Firebase ti mostra un blocco `const firebaseConfig = { apiKey: ..., ... }`. Copia i valori dentro `firebase-config.js` al posto di `INCOLLA_QUI`.

> Questi valori non sono segreti: tutte le app web Firebase li espongono. A proteggere i dati sono le regole e il codice della casa, che è lungo e casuale e sta nel link di invito.

## 2. Metti il sito online con GitHub Pages (circa 5 minuti)

1. Su <https://github.com> crea un nuovo repository **pubblico**, ad esempio `turni-casa`.
2. Clicca **Add file → Upload files**, trascina tutti i file di questa cartella e poi **Commit changes**.
3. Vai in **Settings → Pages**. In *Source* scegli **Deploy from a branch**, poi branch **main** e cartella **/ (root)**, e clicca **Save**.
4. Dopo circa un minuto il sito è online su `https://TUO-UTENTE.github.io/turni-casa/`.

## 3. Usatelo

1. Uno solo apre il sito, crea la casa e inserisce nomi e stanze.
2. Copia il **link di invito** che appare e lo manda nel gruppo della casa.
3. Ognuno apre il link dal telefono, tocca il proprio nome ("Chi sei?") e da lì in poi lo usa normalmente.
4. **Per averlo come app**:
   - iPhone: in Safari tocca *Condividi* e poi *Aggiungi alla schermata Home*.
   - Android: in Chrome apri il menu ⋮ e tocca *Aggiungi a schermata Home* o *Installa app*.

   Se l'app aperta dall'icona chiede il link (su iPhone può succedere la prima volta), incollalo una volta sola e se lo ricorda.

## Come funziona

- **Turni**: ruotano ogni lunedì. Si parte dalle stanze più faticose, una a testa; le stanze in più vanno a chi quella settimana ha meno punti. Con 5 stanze e 4 persone il carico è circa 3-3-3-2 punti e cambia ogni settimana.
- **Scambi**: dal menu "Turno di" su ogni stanza. Vale solo per quella settimana.
- **Fatto**: si sceglie chi l'ha pulita davvero. Se non era il suo turno, conta come "aiuto".
- **Saltate**: una stanza non pulita entro domenica conta come saltata per chi aveva il turno.
- **Più persone insieme**: ogni modifica viene applicata sull'ultima versione del database. Se due persone segnano stanze nello stesso momento, non si cancellano a vicenda.
- **Backup**: in *Impostazioni → Casa e dati* trovate tutto il JSON della casa da copiare, e il campo per ripristinarlo.

## Provarlo sul computer prima di caricarlo

I moduli JavaScript non partono aprendo il file con doppio clic. Serve un piccolo server locale. Dalla cartella del progetto lancia:

```
python3 -m http.server 8000
```

e apri <http://localhost:8000>.
