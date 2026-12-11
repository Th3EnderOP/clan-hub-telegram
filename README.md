# Clan Hub · bot Telegram

Fasi 2, 3 e 4 dello [schema di integrazione](Clan%20Hub%20schema%20integrazione%20Telegram.md): un bot che scrive nei gruppi dei clan quando una guerra **inizia** (all'inizio dei combattimenti) e quando **finisce** (con l'esito), e risponde ai comandi pubblici.

Non dipende da Clan Hub: ha un suo database SQLite. Più avanti verrà unito a Clan Hub.

## Regole dei messaggi
- Un solo messaggio per evento e per gruppo, mai ripetuto (chiave unica nella tabella `outbox`).
- Nessun messaggio tra le 23 e le 8 (ora italiana): restano in coda e partono al mattino.
- Una guerra già iniziata o finita da più di 6 ore non genera messaggi (evita avvisi vecchi al primo avvio).
- Ogni gruppo ha due interruttori: avviso di inizio e avviso di fine.
- I dati arrivano solo dall'API ufficiale di Clash of Clans, in sola lettura.

## Comandi pubblici (fase 3)
| Comando | Cosa fa |
| --- | --- |
| `/clan [#TAG]` | Scheda del clan del gruppo, o di qualsiasi clan col suo tag |
| `/guerra` | Stato della guerra in corso |
| `/donazioni` | Classifica donazioni (prime 10) |
| `/player #TAG` | Scheda pubblica di un giocatore (funziona anche in privato) |
| `/membri [#TAG]` | Elenco membri con ruolo e trofei |
| `/help` | Elenco dei comandi |

- Il bot legge **solo** i messaggi che iniziano con `/`: gli altri vengono scartati subito, senza leggerli né salvarli.
- Se il bot è amministratore del gruppo, Telegram gli consegna tutti i messaggi: il bot li scarta senza leggerne il contenuto. Con il bot non amministratore ne arrivano solo i comandi.
- Una risposta ogni 5 secondi per comando e per gruppo; i dati di Supercell restano in memoria 1 minuto.
- Le risposte ai comandi arrivano anche di notte: la fascia 23-8 vale solo per gli avvisi automatici.
- Il bot riceve i messaggi con il long polling e toglie un eventuale webhook all'avvio.

## Collegamento account e ruoli (fase 4)
Tutto in **chat privata** con il bot.

| Comando | Cosa fa |
| --- | --- |
| `/account #TAG TOKEN` | Collega il giocatore, **verificato** col token API del gioco. Il token non si salva e il messaggio viene cancellato |
| `/account #TAG` | Chiede la conferma di un capo o co-capo del clan (**di fiducia**), con un tocco sui pulsanti |
| `/io` | Il tuo livello e gli account collegati |
| `/scollega` | Cancella i tuoi collegamenti (con `#TAG`, solo quell'account) |
| `/segui #TAGCLAN` · `/non_seguire #TAGCLAN` · `/seguiti` | Clan segnati, con la vista base (massimo 10) |

**Livelli:** Base (chiunque) → Membro → Co-capo → Capo → Amministratore.
- Capi e co-capi si collegano **solo col token**: un collegamento per approvazione arriva al massimo a "Membro".
- Il capo lo assegna l'amministratore a mano (`npm run admin -- capo <#TAGCLAN> <#TAGGIOCATORE>`) e deve collegarsi col token. Il capo del gioco conta come co-capo.
- Il co-capo arriva in automatico dai dati del gioco; amministratori: `ADMIN_TELEGRAM_IDS` nel `.env`.
- Chi esce dal clan conserva le autorizzazioni per 3 giorni, poi torna a "Base". Il controllo gira ogni 30 minuti; se Supercell non risponde non cambia niente.
- Si salvano solo: identificativo Telegram, tag, metodo, data, più clan e ruolo del gioco (servono alla scadenza). Mai il token.
- Chi approva può essere solo un capo/co-capo verificato col token, ancora nel clan, o un amministratore. Alla conferma il bot ricontrolla il giocatore.

## Requisiti
Node.js 22.5 o più recente. Nessuna libreria da installare.

## Prova in locale (senza chiavi)
```
npm test
npm start -- --prova
npm run simula -- "/clan"
npm run simula -- "/account #2PP prova" "/io"   # il token giusto, nella prova, è "prova"
```
`--prova` usa dati finti e scrive i messaggi a schermo, senza token e senza chiamare Supercell. `simula` mostra la risposta a un comando (in Git Bash prima: `export MSYS_NO_PATHCONV=1`).

## Uso vero
1. Crea il bot con BotFather e copia `.env.example` in `.env` con `TELEGRAM_BOT_TOKEN` e `COC_API_KEY` (mai nel repo).
2. Aggiungi il bot al gruppo del clan e ricava l'id del gruppo.
3. Collega il gruppo a mano:
   ```
   npm run admin -- collega <chat_id> <#TAGCLAN>
   ```
4. Avvia con `npm start`.

Altri comandi: `capo`, `capo-togli`, `capi`, `legami`, `revoca <telegram_id>`, `scollega <chat_id>`, `notifiche <chat_id> inizio|fine on|off`, `elenco`, `coda`.

## Cosa non c'è ancora (fasi successive)
`/collega` per i capi, gestione dei gruppi, titoli automatici, controlli sui membri, Mini App, competizioni.
