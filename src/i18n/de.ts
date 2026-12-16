import type { Messages } from './en';

export const de: Messages = {
  tabs: { map: 'Karte', plan: 'Planen', learn: 'Lernen', fly: 'Fliegen' },
  disclaimer:
    'ThermalPath liefert Schätzungen, keine Garantien. Verlasse dich immer auf dein eigenes Urteil, ein zugelassenes Instrument und offizielle Wetter- und Luftraum-Briefings.',
  map: { terrain3d: '3D-Gelände', about: 'Info' },
  forecast: {
    panel: 'Prognose',
    date: 'Tag',
    hour: 'Uhrzeit',
    today: 'Heute',
    layers: 'Ebenen',
    layer: { ceiling: 'Basis', cloud: 'Wolken', wind: 'Wind' },
    windLevel: 'Windhöhe',
    level: { '10m': 'Boden', '850hPa': '850 hPa', '700hPa': '700 hPa' },
    levelHint: {
      '10m': '10 m über Grund',
      '850hPa': 'etwa 1500 m ü. M.',
      '700hPa': 'etwa 3000 m ü. M.',
    },
    status: {
      idle: 'Warte auf die Karte…',
      loading: 'Prognose wird geladen…',
      ready: 'Modell: {{models}}',
      cached: 'zwischengespeichert',
      error: 'Prognose nicht verfügbar: {{error}}',
      tooLarge: 'Gebiet zu groß für die Prognose – bitte hineinzoomen.',
      zoomIn: 'Hineinzoomen, um die Prognose zu laden.',
      noHour: 'Keine Prognose für diese Stunde.',
    },
    legend: {
      ceiling: 'Nutzbare Basis (m ü. M.)',
      ceilingFromCloudbase:
        'Geschätzt aus der Wolkenbasis (T − Td); die Grenzschichthöhe ist für ICON nicht verfügbar.',
      ceilingFromBlh: 'Grenzschichthöhe, begrenzt durch die Wolkenbasis, wo Cumulus erwartet wird.',
      cloud: 'Gesamtbewölkung (%)',
      wind: 'Wind (km/h), Pfeile zeigen in Windrichtung',
    },
    warnings: {
      title: 'Wetterrisiko im Kartenausschnitt',
      strongWind: 'Starker Wind auf 850 hPa (> {{kmh}} km/h)',
      precipitation: 'Niederschlag erwartet (> {{mm}} mm/h)',
      overdevelopment: 'Überentwicklungsgefahr: hohe CAPE (> {{cape}} J/kg) bei schwacher Hemmung',
    },
  },
  comingSoon: {
    plan: 'Planen: Routenplanung vom Start zum Ziel. Kommt in Meilenstein 5.',
    learn: 'Lernen: IGC-Upload und Thermikanalyse. Kommt in Meilenstein 6.',
    fly: 'Fliegen: Thermik-Navigation im Flug. Kommt später.',
  },
  about: {
    title: 'Über ThermalPath',
    intro: 'Ein Werkzeug für Thermikprognose und Routenplanung für Gleitschirmpiloten.',
    sources: 'Datenquellen und Lizenzen',
    close: 'Schließen',
  },
};
