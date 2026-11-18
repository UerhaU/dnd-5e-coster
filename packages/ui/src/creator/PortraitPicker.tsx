import { PORTRAIT_BORDERS, type PortraitBorder } from '@koster/shared';
import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useApi } from '../api/api-context';
import { Button } from '../components/Button';
import { Radio } from '../components/Fields';
import { Portrait } from '../components/Portrait';
import { PORTRAIT_ACCEPT, portraitFromFile, recolorPortrait } from '../portrait/canvas';

// Простой портрет (Р38, часть Г3): загрузка PNG/JPG/WebP → пикселизация в 118×118
// ближайшим соседом → обводка 5 px внутри 128×128 → сразу в user.db (`PUT /portrait`).
// Редактор портрета (раскладка снаряжения, эмоции) — этап 4.4.

const BORDER_NAMES: Record<PortraitBorder, string> = {
  '#263751': 'Ультрамарин',
  '#8C3528': 'Киноварь',
};

export function PortraitPicker({
  characterId,
  updatedAt,
  onChanged,
}: {
  characterId: string;
  updatedAt: string | null;
  onChanged: (updatedAt: string | null) => Promise<void>;
}) {
  const api = useApi();
  const inputId = useId();
  const stored = useQuery({
    queryKey: ['portrait', characterId, updatedAt],
    queryFn: () => api.portrait(characterId),
    enabled: updatedAt !== null,
    staleTime: Infinity,
  });
  const [chosen, setChosen] = useState<PortraitBorder | null>(null);
  const border = chosen ?? stored.data?.border ?? PORTRAIT_BORDERS[0];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<string | null>) {
    setBusy(true);
    setError(null);
    try {
      await onChanged(await action());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }

  const upload = (file: File) =>
    run(async () => {
      const png = await portraitFromFile(file, border);
      return (await api.savePortrait(characterId, png, border)).updatedAt;
    });

  const recolor = (next: PortraitBorder) => {
    setChosen(next);
    const png = stored.data?.png;
    if (!png || next === stored.data?.border) return;
    void run(async () => {
      const recolored = await recolorPortrait(png, next);
      return (await api.savePortrait(characterId, recolored, next)).updatedAt;
    });
  };

  return (
    <section className="portrait-picker" aria-label="Портрет" data-testid="portrait-picker">
      <Portrait characterId={characterId} updatedAt={updatedAt} size="large" />
      <label className="field" htmlFor={inputId}>
        <span className="field__label">Загрузить PNG, JPG или WebP</span>
        <input
          id={inputId}
          className="input portrait-picker__file"
          type="file"
          accept={PORTRAIT_ACCEPT}
          disabled={busy}
          aria-invalid={error ? true : undefined}
          data-testid="portrait-file"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void upload(file);
          }}
        />
      </label>
      <p className="caption">
        Превью 128×128: картинка пикселизуется и вписывается в 118×118, обводка 5 px внутри
        квадрата.
      </p>
      <fieldset className="portrait-picker__borders">
        <legend className="field__label">Цвет обводки</legend>
        {PORTRAIT_BORDERS.map((color) => (
          <Radio
            key={color}
            name={`${inputId}-border`}
            label={
              <span className="portrait-picker__swatch-label">
                <span
                  className={`portrait-picker__swatch portrait-picker__swatch--${color.slice(1)}`}
                />
                {BORDER_NAMES[color]}
              </span>
            }
            checked={border === color}
            disabled={busy}
            onChange={() => recolor(color)}
          />
        ))}
      </fieldset>
      {busy && (
        <p className="caption" role="status">
          Портрет сохраняется…
        </p>
      )}
      {error && (
        <p className="control__note control__note--error" role="alert">
          ! {error}
        </p>
      )}
      {updatedAt !== null && (
        <Button
          variant="quiet"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              await api.deletePortrait(characterId);
              return null;
            })
          }
        >
          Убрать портрет
        </Button>
      )}
    </section>
  );
}
