# Radno vrijeme – Android aplikacija

Android aplikacija za djelatnike. Djelatnik pritisne **Dolazak** ili **Odlazak**, a aplikacija preko GPS-a
mobitela očita lokaciju i pošalje je, zajedno s vremenom, na vaš poslužitelj (`server.js` iz glavne mape).
Administracija ostaje u pregledniku na `https://vasa-adresa/admin`.

- Android 7.0 ili noviji
- lokacija se očitava **samo u trenutku pritiska**, ne prati djelatnika u pozadini
- djelatnik ostaje prijavljen 30 dana, a prijavu odjavljuje administrator promjenom PIN-a ili deaktivacijom
- adresa poslužitelja upisuje se pri prvom pokretanju ili se ugradi u aplikaciju (vidi niže)

> Prvo mora raditi poslužitelj (`server.js`). Aplikacija bez njega nema kamo spremati zapise.

## Kako dobiti APK

### Način 1: GitHub (bez instalacije ičega, preporučeno)

1. Napravite (privatni) repozitorij na GitHubu i u njega stavite cijelu mapu `evidencija` (s mapom `.github`).
2. Neobavezno: u repozitoriju otvorite **Settings → Secrets and variables → Actions → Variables** i dodajte
   `SERVER_URL` = `https://evidencija.vasa-firma.hr`. Tada je adresa ugrađena i djelatnici je ne moraju upisivati.
3. Otvorite **Actions → Android APK → Run workflow**.
4. Nakon 5-ak minuta, na stranici pokretanja pod **Artifacts** preuzmite `radno-vrijeme-android` (zip s `.apk` datotekom).

### Način 2: Android Studio

```bash
cd android-app
npm install
SERVER_URL=https://evidencija.vasa-firma.hr npm run sync   # SERVER_URL je neobavezan
npx cap open android                                       # otvara Android Studio
```
U Android Studiju: **Build → Build App Bundle(s) / APK(s) → Build APK(s)**.
Iz naredbenog retka (uz instaliran Android SDK i JDK 21): `npm run apk`, a APK je u
`android/app/build/outputs/apk/debug/app-debug.apk`.

## Instalacija na mobitele

APK pošaljite djelatnicima (e-mailom, WhatsAppom, preko USB-a ili poveznice).
Na mobitelu: otvorite datoteku → dopustite **Instaliraj nepoznate aplikacije** za tu aplikaciju → Instaliraj.
Pri prvom pokretanju: adresa poslužitelja (ako nije ugrađena) → šifra i PIN → obavijest o lokaciji →
Android pita za dopuštenje: odaberite **Precizna** i **Dok se aplikacija koristi**.

Za Google Play trebate potpisano izdanje (`.aab`):
1. Napravite ključ: `keytool -genkey -v -keystore release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias radnovrijeme`
2. Na GitHubu dodajte tajne (**Settings → Secrets → Actions**): `ANDROID_KEYSTORE_BASE64` (izlaz naredbe `base64 -w0 release.jks`),
   `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` (`radnovrijeme`) i `ANDROID_KEY_PASSWORD`.
3. Workflow će tada uz APK izgraditi i potpisani `.aab` za Play Console.

Ključ (`release.jks`) i lozinke čuvajte na sigurnom: bez njih ne možete objaviti nadogradnju.

## Važno o poslužitelju

- Koristite **https://** adresu. Aplikacija dopušta i `http://` (npr. `http://192.168.1.10:3000` u lokalnoj mreži za testiranje), ali tada se PIN i lokacija šalju nešifrirano.
- Poslužitelj mora biti nove verzije (s `/api/ping` i prijavom tokenom). `server.js` u ovom paketu to već ima.

## Promjene

- Izgled i ponašanje: `www/index.html` (izgled) i `src/app.js` (logika). Nakon promjene pokrenite `npm run sync`.
- Naziv i ID aplikacije: `capacitor.config.json` (`appName`, `appId`). ID promijenite **prije** prve objave.
- Ikona: `android/app/src/main/res/mipmap-*`.
