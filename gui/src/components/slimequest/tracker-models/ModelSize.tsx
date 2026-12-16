// How big a tracker model is in the headset.
import { useLocalization } from '@fluent/react';
import { useEffect, useState } from 'react';
import { Vector3 } from 'three';
import { Typography } from '@/components/commons/Typography';
import { NumberField, Row, ROWS } from './fields';
import { modelDimensions } from './headsetModel';
import {
  modelSignature,
  ResolvedModel,
  setModelSize,
  useModelSize,
} from './store';

/** The model's sides in millimetres, as X × Y × Z; null until it is loaded. */
function useDimensions(model: ResolvedModel | null): Vector3 | null {
  const [size, setSize] = useState<Vector3 | null>(null);
  useEffect(() => {
    let alive = true;
    setSize(null);
    if (model)
      modelDimensions(model)
        .then((s) => alive && setSize(s.multiplyScalar(1000)))
        .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [modelSignature(model)]);
  return size;
}

export function ModelSizeSection({
  modelId,
  model,
}: {
  modelId: string;
  model: ResolvedModel | null;
}) {
  const { l10n } = useLocalization();
  const percent = useModelSize(modelId);
  const size = useDimensions(model?.id === modelId ? model : null);
  return (
    <div className="flex flex-col gap-3">
      <div className={ROWS}>
        <Row label={l10n.getString('slimequest-models-size')}>
          <NumberField
            label={l10n.getString('slimequest-models-size')}
            value={percent}
            step={5}
            min={10}
            max={500}
            onChange={(value) => setModelSize(modelId, value)}
          />
          {size && (
            <Typography color="secondary">
              {l10n.getString('slimequest-models-size-mm', {
                size: size
                  .toArray()
                  .map((mm) => Math.round((mm * percent) / 100))
                  .join(' × '),
              })}
            </Typography>
          )}
        </Row>
      </div>
      {model?.builtin && (
        <Typography color="secondary">
          {l10n.getString('slimequest-models-size-builtin')}
        </Typography>
      )}
    </div>
  );
}
