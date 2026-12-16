export const en = {
  tabs: { map: 'Map', plan: 'Plan', learn: 'Learn', fly: 'Fly' },
  disclaimer:
    'ThermalPath gives estimates, not guarantees. Always use your own judgement, an approved instrument and official weather/airspace briefings.',
  map: { terrain3d: '3D terrain', about: 'About' },
  forecast: {
    panel: 'Forecast',
    date: 'Day',
    hour: 'Time',
    today: 'Today',
    layers: 'Layers',
    layer: { ceiling: 'Ceiling', cloud: 'Clouds', wind: 'Wind' },
    windLevel: 'Wind level',
    level: { '10m': 'Surface', '850hPa': '850 hPa', '700hPa': '700 hPa' },
    levelHint: {
      '10m': '10 m above ground',
      '850hPa': 'about 1500 m MSL',
      '700hPa': 'about 3000 m MSL',
    },
    status: {
      idle: 'Waiting for the map…',
      loading: 'Loading forecast…',
      ready: 'Model: {{models}}',
      cached: 'cached',
      error: 'Forecast unavailable: {{error}}',
      tooLarge: 'Area too large for the forecast — zoom in.',
      zoomIn: 'Zoom in to load the forecast.',
      noHour: 'No forecast for this hour.',
    },
    legend: {
      ceiling: 'Usable ceiling (m MSL)',
      ceilingFromCloudbase:
        'Estimated from cloud base (T − Td); boundary layer height is not available for ICON.',
      ceilingFromBlh: 'Boundary layer height, capped at cloud base where cumulus is forecast.',
      cloud: 'Total cloud cover (%)',
      wind: 'Wind (km/h), arrows point downwind',
    },
    warnings: {
      title: 'Weather risk in view',
      strongWind: 'Strong wind at 850 hPa (> {{kmh}} km/h)',
      precipitation: 'Precipitation forecast (> {{mm}} mm/h)',
      overdevelopment: 'Overdevelopment risk: high CAPE (> {{cape}} J/kg) with weak inhibition',
    },
  },
  comingSoon: {
    plan: 'Plan mode: route planning from launch to goal. Coming in Milestone 5.',
    learn: 'Learn mode: IGC upload and thermal analysis. Coming in Milestone 6.',
    fly: 'Fly mode: in-flight next-thermal guidance. Coming later.',
  },
  about: {
    title: 'About ThermalPath',
    intro: 'A thermal forecast and route planning tool for paraglider pilots.',
    sources: 'Data sources and attribution',
    close: 'Close',
  },
};

export type Messages = typeof en;
