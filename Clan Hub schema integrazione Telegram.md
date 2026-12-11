# Clan Hub: schema integrazione Telegram

Dec 11, 2026 · @Salvo

## Obiettivo

Clan Hub passa da app per 4 clan fissi a un'app in cui ognuno vede il proprio clan attuale in base al ruolo, con un bot Telegram che avvisa di inizio e fine delle guerre. Si costruisce a fasi sulla VPS esistente, che ha già database, login e https su clanalytics.it.

Principi da rispettare in tutto il progetto:

- I dati di gioco arrivano solo dalle API ufficiali di Clash of Clans, che sono in sola lettura.
- Nessuna registrazione obbligatoria per le funzioni pubbliche; nei gruppi, però, il bot mette a ogni membro il titolo con il nome di gioco.
- Il bot scrive poco: pochi messaggi, mai di notte, spegnibili dai capi.
- Il token API del gioco non viene mai salvato.
- Lo sviluppo procede a fasi con Claude Code, una alla volta, ognuna testata prima della successiva.

## Come funziona l'app: proprio clan e clan segnati

Ogni persona vede il clan in cui gioca ora, con i permessi del suo ruolo, e può seguire altri clan con una vista base.

- **Clan attuale:** deriva dal giocatore collegato (vedi collegamento account). Il ruolo si aggiorna dai dati del clan.
- **Clan segnati:** come i clan salvati nel gioco. Si aggiunge un clan con il suo #TAG e lo si segue con la vista base, fatta di dati già pubblici.
- **Vista estesa su un clan non proprio:** solo con approvazione dell'amministratore, concessa per clan e non per singola persona.
- **Ruolo di capo:** lo assegna l'amministratore a mano. Gli altri ruoli (co-capo, anziano, membro) arrivano in automatico dai dati del clan.
- **Cambio clan:** chi esce da un clan perde le autorizzazioni di quel clan dopo 3 giorni.

## Ruoli e livelli di visione

Quattro livelli, dal più aperto al più riservato. Ogni livello include tutto quello dei precedenti.

| Livello | Chi | Cosa vede o può fare |
| --- | --- | --- |
| Base | Chiunque, anche non collegato; vale anche per i clan segnati | Nome, livello e numero membri del clan; guerra in corso e ultimi risultati; elenco membri con ruolo e trofei |
| Membro | Giocatore collegato, nel proprio clan (anziani inclusi) | Classifica donazioni; partecipazione a guerra, CWL e raid; la propria scheda; classifiche delle competizioni |
| Capo e co-capo | Verificati col token API | Inattivi e attacchi mancati nel tempo, solo nella Mini App; impostazioni di notifiche e gruppi del proprio clan |
| Amministratore | Solo l'amministratore generale | Tutti i clan; approvazioni di accessi extra; assegnazione del ruolo di capo; gestione di tutti i gruppi Telegram |

Regole:

- Le funzioni da capo e co-capo richiedono sempre il token: l'approvazione di un capo non basta.
- Collegare un gruppo Telegram a un clan lo può fare solo un capo verificato o l'amministratore.
- Gli inattivi non compaiono mai nei gruppi Telegram.

## Collegamento account e privacy

Il collegamento unisce l'account Telegram al tag del giocatore. Non è obbligatorio: senza, restano le funzioni pubbliche. Telegram identifica già la persona, quindi resta da collegare solo il tag.

| Metodo | Come funziona | Livello di fiducia |
| --- | --- | --- |
| Token API | Il giocatore inserisce il token API dalle impostazioni del gioco; l'app verifica col server di Clash of Clans che sia il suo e lo scarta | Verificato |
| Approvazione del capo | Il giocatore scrive il proprio tag; un capo o co-capo del suo clan conferma con un tocco | Di fiducia |

Dove serve cosa:

- Capi e co-capi: solo token.
- Membri: token oppure approvazione del capo, a scelta.
- Nessuno: funzioni pubbliche nei gruppi e vista base.

Regole di privacy:

- Il token API non si salva mai.
- Si salvano solo l'identificativo Telegram, il tag del giocatore, il metodo di verifica e la data.
- `/scollega` cancella il collegamento.
- Chi esce dal clan perde le autorizzazioni di quel clan dopo 3 giorni.
- Nei gruppi il bot legge solo i comandi, non le conversazioni.
- Gli avvisi privati partono solo se la persona li attiva.
- I dati extra (storico donazioni e attacchi) li vede solo chi ha il ruolo o l'approvazione dell'amministratore.

## Gruppi Telegram e comandi

Il bot scrive nei gruppi chat che i clan hanno già, uno per clan. Ogni gruppo è collegato a un solo clan.

- **Collegare un gruppo:** si aggiunge il bot e un capo scrive `/collega #TAGCLAN`. Il bot controlla che chi scrive sia capo verificato di quel clan; l'amministratore può farlo per tutti.
- **Gruppo dei capi:** facoltativo, piccolo, per riepiloghi comuni e comunicazioni dell'amministratore. L'app funziona anche senza.
- **Impostazioni:** ogni capo accende e spegne le notifiche del proprio gruppo dalla Mini App.

* **Titolo automatico:** è obbligatorio: il bot imposta a ogni membro del gruppo il titolo accanto al nome (circa 16 caratteri) con il nome di gioco, così si sa sempre chi scrive. Chi non è ancora collegato riceve un titolo provvisorio e viene avvisato di collegarsi: nel gruppo il bot lo menziona con l'invito, e in privato se la persona ha avviato il bot. I capi e i co-capi del clan ricevono l'elenco dei non collegati, con l'avviso di intervenire; cosa fare di chi non si collega (insistere, rimuovere dal gruppo) lo decide il capo, non il bot. Gli avvisi sono pochi e non ripetuti di continuo, come per ogni notifica. Il bot deve essere amministratore del gruppo con il permesso di aggiungere amministratori, e li promuove senza altri permessi. Il bot può cambiare il titolo solo agli amministratori che ha promosso lui: quando una persona si collega, il bot la toglie dagli amministratori e la ripromuove con il titolo. Se Telegram non permette al bot di togliere chi è stato promosso a mano (da verificare), l'amministratore lo fa una volta a mano e il bot completa la ripromozione. Per il limite di amministratori vedi i punti aperti.

| Comando | Chi può usarlo | Cosa fa |
| --- | --- | --- |
| `/clan` | Tutti | Scheda del clan collegato al gruppo |
| `/guerra` | Tutti | Stato della guerra in corso |
| `/player #TAG` | Tutti | Scheda pubblica di un giocatore |
| `/donazioni` | Tutti | Classifica donazioni del clan |
| `/collega #TAGCLAN` | Capo verificato, amministratore | Collega il gruppo a un clan |
| `/scollega` | Chiunque, in privato | Cancella il proprio collegamento account |

Gli inattivi non hanno un comando in chat: si vedono solo nella Mini App, a capi e co-capi.

### Controlli sui membri del gruppo

Il bot non fa mai nulla da solo: avvisa i capi, chiede se può togliere la persona da Telegram e agisce solo dopo la conferma di un capo. Non può toglierla dal clan, perché l'API del gioco è in sola lettura.

| Situazione | Quando scatta | Cosa fa il bot |
| --- | --- | --- |
| Giocatore nel clan, non collegato a Telegram | Dopo più di 7 giorni nel clan | Avvisa i capi di farlo entrare e collegare |
| Membro inattivo nel gioco | Nessuna attività di gioco da un mese (donazioni, attacchi in guerra, raid) | Avvisa i capi che non è più attivo nel gioco e chiede se può toglierlo da Telegram |
| Membro del gruppo che non è più nel clan | Fuori dal clan da più di 14 giorni | Avvisa i capi che non è più nel clan e chiede se può toglierlo da Telegram |

L'avviso ai capi arriva nella Mini App e in privato, non nel gruppo dei clan. Un avviso per caso, senza ripetizioni continue. L'inattività si misura dai dati di gioco dell'API, non da quello che la persona scrive su Telegram: il bot non può vedere l'ultimo accesso a Telegram.

## Notifiche

La prima versione manda solo due messaggi per guerra, nel gruppo del clan.

| Evento | Quando | Contenuto |
| --- | --- | --- |
| Guerra iniziata | Appena l'API mostra la guerra in preparazione o in corso | Clan avversario e dimensione della guerra |
| Guerra finita | Appena l'API mostra il risultato | Esito e punteggio finale |

Regole anti-spam, valide per ogni notifica presente e futura:

- Un solo messaggio per evento, mai ripetuto.
- Nessun messaggio di notte, indicativamente tra le 23 e le 8; quelli in coda partono al mattino.
- Ogni capo può spegnere ogni tipo di notifica per il proprio gruppo.
- Gli avvisi privati partono solo per chi li ha attivati.

Fuori dalla prima versione: entrate, uscite e promozioni (troppo frequenti), promemoria di attacco, riepilogo settimanale, messaggi su CWL e raid.

## Competizioni dentro il clan

Le gare restano dentro ogni clan; le sfide tra clan sono rimandate, ma la struttura dati deve poterle accogliere in seguito. Tutto si calcola dai dati dell'API. Le competizioni partono dopo la prima versione, perché questa manda solo i messaggi di inizio e fine guerra.

| Fase | Funzione | Come funziona |
| --- | --- | --- |
| Seconda | Classifica settimanale | Donazioni, attacchi in guerra e oro dei raid; si azzera ogni lunedì |
| Seconda | Giocatore della settimana | Il bot lo annuncia nel gruppo |
| Terza | Punti stagione | Punti per attacchi, stelle, donazioni e raid; classifica di fine mese |
| Terza | Traguardi e badge | Sfide personali, per esempio guerre senza attacchi saltati |

Regola: nel gruppo si celebrano solo i migliori. L'elenco di chi è inattivo non compare mai in chat.

## Mini App Telegram

La Mini App è Clan Hub aperto dentro Telegram da un pulsante del bot. Telegram comunica chi sta aprendo la pagina, quindi non servono password.

- **Cosa mostra:** la panoramica del clan dell'utente, secondo il suo livello (membro, capo o co-capo).
- **Cosa contiene in più della chat:** inattivi e attacchi mancati (capi e co-capi), impostazioni di notifiche e gruppi, richieste di approvazione.
- **Cosa serve:** la web app esistente adattata allo schermo del telefono, più il collegamento account. Telegram richiede un indirizzo https, già disponibile su clanalytics.it.
- **Quando:** ultima fase, dopo notifiche, comandi e collegamento account, perché dipende da tutti e tre.

## Architettura su VPS

&#91;embedded content: architettura sulla VPS · 4 componenti, 2 nuovi\]

Il bot e il controllore guerra sono i due programmi nuovi: vivono nello stesso progetto di Clan Hub e usano il suo database. Clan Hub continua a leggere l'API come oggi.

Le tabelle da aggiungere al database:

- collegamenti tra account Telegram e giocatore (metodo di verifica e data);
- gruppi Telegram collegati ai clan;
- clan segnati da ogni utente;
- richieste e approvazioni di accessi extra, per clan;
- guerre già notificate, per non ripetere lo stesso messaggio;
- data di uscita dal clan, per applicare i 3 giorni di tolleranza.

## Ordine di sviluppo

Ogni fase si testa prima della successiva. Il test iniziale lo fanno l'amministratore e qualche amico; poi si aprono i capi e infine i membri.

1. **Controllo del progetto esistente:** Claude Code legge Clan Hub e riassume database, login, https e come legge l'API. Nessuna modifica.
2. **Bot e notifiche:** creazione del bot, controllore guerra, messaggi di guerra iniziata e finita. I gruppi li collega a mano l'amministratore.
3. **Comandi pubblici:** `/clan`, `/guerra`, `/player #TAG`, `/donazioni`.
4. **Collegamento account e ruoli:** token API e approvazione del capo, ruoli e visione per livello nell'app, clan segnati, scadenza di 3 giorni dopo l'uscita dal clan.
5. **Gestione dei gruppi dai capi:** `/collega #TAGCLAN` per i capi verificati, impostazioni delle notifiche e titolo automatico accanto al nome, avvisi ai non collegati e ai capi, controlli su inattivi e usciti dal clan.
6. **Mini App:** panoramica del clan, inattivi per capi e co-capi, approvazioni.
7. **Competizioni:** classifica settimanale e giocatore della settimana, poi punti stagione e traguardi.

## Idee rimandate e punti aperti

- **Riconoscere chi scrive nei gruppi:** oggi i membri sono amministratori senza permessi con un titolo piccolo accanto al nome. Deciso: lo fa il bot per tutti i membri del gruppo (vedi Gruppi Telegram e comandi). Limite di amministratori: una fonte secondaria indica 50 per chat, da confermare. Oggi i gruppi non ci arrivano e funzionano già con tutti amministratori; se un gruppo lo superasse, il titolo varrebbe solo per chi sta nel limite e gli altri si riconoscerebbero con un comando /chi. Il titolo accetta al massimo 16 caratteri, senza emoji. Alternativa rimandata: un comando `/chi` che risponde con il giocatore collegato.
- **Sfide tra clan:** rimandate; la struttura dati resta pronta.
- **Notifiche escluse dalla prima versione:** entrate, uscite, promozioni, promemoria di attacco, riepilogo settimanale, CWL e raid.
- **Approvazione degli accessi extra:** da decidere se le richieste arrivano all'amministratore in app o su Telegram.

* **Rimozione dal gruppo:** basta la conferma di un capo del clan. Se nessun capo risponde, il bot non intraprende azioni e avvisa gli amministratori che non ci sono state risposte. L'avviso scatta dopo 7 giorni senza risposta. Le soglie di 7 giorni (senza risposta e non collegati), 14 giorni (fuori dal clan) e un mese (inattivi) vanno rese modificabili dall'amministratore.
