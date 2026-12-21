# Gemeinsame SchaltBase-Oberfläche

Die Werkzeuge laden `design.css` nach ihren eigenen Styles. Die gemeinsame Gestaltung umfasst Navigation, Header, Typografie, Karten, Eingaben und Tabellen. Die technischen Tabellen haben eine eigene Registerleiste über dem Inhalt.

Die Seitennavigation zeigt Werkstatt und Büro. Auf schmalen Bildschirmen lässt sie sich über die Menüschaltfläche öffnen. Bewegungen beachten `prefers-reduced-motion`. Beim Drucken wird die zusätzliche Navigation ausgeblendet. Fachliche Zustandsfarben, Gerätewerte, Berechnungen und Speicherformate bleiben in den bisherigen Modulen.

Neue Werkzeuge in allen Navigationslisten sowie der Startseite ergänzen. Bei Änderungen Cache-Version in `sw.js` und Stylesheet-Version gemeinsam aktualisieren. Keine externen Schrift- oder Design-Abhängigkeiten.

## Darstellung

Neue Seiten laden `ui/theme.js` synchron vor dem ersten Stylesheet, danach `ui/theme.css` und die Sprachauswahl. Die Schaltfläche erscheint neben `.sb-language`. Die Produktseiten werden mit `node tools/build-product-pages.mjs` aus der gemeinsamen Vorlage erzeugt. Die Wärmeberechnung bleibt ausgenommen.

Ohne Auswahl gilt die Systemeinstellung. Homepage, Produktseiten und Login teilen sich den Eintrag `schaltbase.ui.theme` in `localStorage`. Die Werkzeuge übernehmen diesen Wert, bis das angemeldete Konto eine eigene Auswahl unter `schaltbase.ui.theme.user.<id>` speichert. Die Einstellung gilt im jeweiligen Browserprofil. Die Zeichenfläche hat einen eigenen Eintrag mit dem Zusatz `.paper` und folgt standardmässig der Oberfläche.

Bei einem Farbwechsel blendet die sichtbare Seite während 250 ms über. Die View Transitions API erfasst auch Farbverläufe und das geöffnete CAD-Blatt. Ältere Browser animieren die Farben mit CSS. Beim Laden, bei der Rückkehr aus dem Seiten-Cache und mit aktivierter Einstellung «Bewegung reduzieren» erscheint die Ansicht sofort.

Die dunkle Palette gilt nur am Bildschirm. Komponenten verwenden die bisherigen hellen Farben als Rückfallwerte, etwa `background:var(--theme-panel,white)`. Fachliche Farbwerte wie die Leiterfarben bleiben unabhängig davon. In Schema und Dispo gelten die Regeln für dunkles Papier nur innerhalb von `#paper`. Die Exporte erzeugen ihre eigenen Zeichnungen.

Mit `node --test tests/interface-theme.test.mjs` lassen sich Startwerte, Kontowechsel und die Einbindung in die Seiten prüfen.

## Frühere Designprüfung

Bei der früheren Designprüfung bestanden 122 Tests. Alle acht damaligen Seiten wurden im Browser kontrolliert. Die Schienenberechnung mit 800 × 1800 mm und zwei Seitenprofilen ergab 3520 mm. Litzenvergleich für 63 A sowie Wechsel zu Kupfer und ABB geprüft. Ordner- und Farbtabellen laden. PDF-/Excel-Export in diesem Design-Update nicht erneut mit vollständigen Projektdateien geprüft.
