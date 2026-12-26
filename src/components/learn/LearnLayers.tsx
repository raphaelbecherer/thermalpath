import { useTranslation } from 'react-i18next';
import { useLearnStore, type LearnLayer } from '../../store/learnStore';
import { ForecastLayerRow, LayerGroup, ToggleRow } from '../LayerRow';
import { IconClimb, IconGlider, IconRoute, IconThermal } from '../ui/icons';

const ICONS: Record<LearnLayer, typeof IconRoute> = {
  track: IconGlider,
  missed: IconClimb,
  route: IconRoute,
  score: IconThermal,
};

/** Layer sheet on the Learn tab: the flight, and the forecast of its day instead of today's. */
export function LearnLayers() {
  const { t } = useTranslation();
  const layers = useLearnStore((s) => s.layers);
  const toggle = useLearnStore((s) => s.toggleLayer);
  const row = (l: LearnLayer) => (
    <ToggleRow
      key={l}
      id={`learn-${l}`}
      on={layers[l]}
      label={l === 'score' ? t('forecast.layer.score') : t(`learn.layers.${l}`)}
      desc={t(`learn.layers.desc.${l}`)}
      icon={ICONS[l]}
      onClick={() => toggle(l)}
    />
  );
  return (
    <>
      <LayerGroup title={t('learn.layers.flight')}>
        {(['track', 'missed', 'route'] as const).map(row)}
      </LayerGroup>
      <LayerGroup title={t('learn.layers.forecast')}>
        {row('score')}
        <ForecastLayerRow layer="wind" />
      </LayerGroup>
    </>
  );
}

export default LearnLayers;
