# Clan Hub · bot Telegram

Fase 2 dello [schema di integrazione](Clan%20Hub%20schema%20integrazione%20Telegram.md): un bot che scrive nei gruppi dei clan quando una guerra **inizia** (all'inizio dei combattimenti) e quando **finisce** (con l'esito).

Non dipende da Clan Hub: ha un suo database SQLite. Più avanti verrà unito a Clan Hub.

## Regole dei messaggi
- Un solo messaggio per evento e per gruppo, mai ripetuto (chiave unica nella tabella `outbox`).
- Nessun messaggio tra le 23 e le 8 (ora italiana): restano in coda e partono al mattino.
- Una guerra già iniziata o finita da più di 6 ore non genera messaggi (evita avvisi vecchi al primo avvio).
- Ogni gruppo ha due interruttori: avviso di inizio e avviso di fine.
- I dati arrivano solo dall'API ufficiale di Clash of Clans, in sola lettura.

## Requisiti
Node.js 22.5 o più recente. Nessuna libreria da installare.

## Prova in locale (senza chiavi)
```
npm test
npm start -- --prova
```
`--prova` usa una guerra finta e scrive il messaggio a schermo, senza token e senza chiamare Supercell.

## Uso vero
1. Crea il bot con BotFather e copia `.env.example` in `.env` con `TELEGRAM_BOT_TOKEN` e `COC_API_KEY` (mai nel repo).
2. Aggiungi il bot al gruppo del clan e ricava l'id del gruppo.
3. Collega il gruppo a mano:
   ```
   npm run admin -- collega <chat_id> <#TAGCLAN>
   ```
4. Avvia con `npm start`.

Altri comandi: `scollega <chat_id>`, `notifiche <chat_id> inizio|fine on|off`, `elenco`, `coda`.

## Cosa non c'è ancora (fasi successive)
Comandi nei gruppi, collegamento degli account, `/collega`, titoli automatici, controlli sui membri, Mini App, competizioni.
