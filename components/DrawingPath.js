'use client';

import { useState } from 'react';
import { FiChevronDown, FiChevronUp, FiFileText, FiFolder, FiPlus, FiX } from 'react-icons/fi';
import { codesOnly, drawingFields, fieldSources, maxParts, validLabel } from '@/lib/drawing-questions';
import useDrawingDrag from './useDrawingDrag';

const targets = [
  { key: 'folders', label: 'Folders', icon: FiFolder, hint: 'Client name / Project number' },
  { key: 'file', label: 'File name', icon: FiFileText, hint: 'Drawing number - Revision' },
];
const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded border border-white/20 bg-slate-900 px-2 text-sm hover:border-accent-cyan';
const zoneStyle = 'min-w-0 rounded border border-dashed border-white/30 p-3 data-[over=true]:border-accent-amber data-[over=true]:bg-amber-400/15';
const control = 'grid size-9 shrink-0 place-items-center rounded hover:bg-white/10 disabled:opacity-30';
const input = 'min-h-11 min-w-0 w-full rounded border border-white/25 bg-slate-950 px-3 text-base';
const description = 'Drawing description';
const sampleValues = new Map([
  ['Drawing name', 'Roof eaves'],
  ['Drawing description', 'Standing seam roof at eaves'],
  ['Drawing number', 'A-502'],
  ['Client name', 'Northbank Estates'],
  ['Project name', 'Orchard House'],
  ['Project number', '2417'],
  ['Revision', 'Rev C'],
]);

function fullPath({ folders, file }, storage, format) {
  const roots = {
    'Shared drive or server': 'P:',
    'SharePoint or OneDrive': 'SharePoint / Documents',
    'Autodesk Docs': 'Autodesk Docs / Project Files',
    'Local computers': 'C:\\Projects',
  };
  const root = roots[storage] || 'Projects';
  const separator = root.includes(':') ? '\\' : ' / ';
  const sample = (label) => sampleValues.get(label) ?? label;
  const parts = [root, ...folders.map(sample)];

  if (file.length) {
    const name = file.map(sample).join(' - ');
    const extension = format === 'Native CAD or BIM file' ? '.dwg' : '.pdf';
    parts.push(/\.(pdf|dwg|dxf|rvt|ifc|dgn|jpg|png|tiff?)$/i.test(name) ? name : name + extension);
  }

  return parts.join(separator);
}

export function pathAnswers(form) {
  const folders = form.getAll('folders');
  const file = form.getAll('file');
  const sources = [...new Set([...folders, ...file])].map((field, index) => ({
    field,
    locations: field === description ? form.getAll('descriptions').filter((item) => item !== codesOnly) : form.getAll('location-' + index),
    other: form.get(field === description ? 'descriptionOther' : 'other-' + index) || '',
  }));

  return { folders, file, sources };
}

function Handle() {
  return (
    <svg aria-hidden="true" width="10" height="16" fill="currentColor" className="shrink-0 text-accent-cyan">
      {[3, 8, 13].map((y) => (
        <g key={y}><circle cx="2" cy={y} r="1.4" /><circle cx="8" cy={y} r="1.4" /></g>
      ))}
    </svg>
  );
}

function Sources({ fields }) {
  const [sources, setSources] = useState(new Map());
  const [target, setTarget] = useState('');
  const rows = fields.includes(description) ? fields : [...fields, description];
  const selected = rows.includes(target) ? target : rows[0];

  function assign({ label }, field, toggle = false) {
    const current = sources.get(field) || [];
    const next = new Set(current);

    if (toggle && next.has(label)) {
      next.delete(label);
    } else {
      if (label === codesOnly) {
        next.clear();
      }

      next.delete(codesOnly);
      next.add(label);
    }

    setSources(new Map(sources).set(field, [...next]));
    setTarget(field);
  }

  const { grip, zone, ghost } = useDrawingDrag('source', (item, field) => assign(item, field));

  return (
    <div className="space-y-3">
      {ghost}
      <h4 className="font-semibold">Where would you look for these details?</h4>
      <p className="text-sm leading-6 text-slate-300">
        Drag a source onto a detail below. Or select a detail and tap its sources.
      </p>
      <div className="flex flex-wrap gap-2">
        {fieldSources.map((label) => (
          <button
            key={label}
            type="button"
            className={button + ' cursor-grab aria-pressed:border-accent-cyan aria-pressed:bg-cyan-400/10'}
            aria-pressed={sources.get(selected)?.includes(label) ?? false}
            {...grip({ label }, () => assign({ label }, selected, true))}
          >
            <Handle />{label}
          </button>
        ))}
      </div>
      {rows.map((field, index) => {
        const locations = sources.get(field) || [];
        const isDescription = field === description;
        const prompt = isDescription ? 'Where would words like “roof eaves” appear?' : field;

        return (
          <div
            key={field}
            role="group"
            aria-label={'Sources for ' + prompt}
            {...zone(field)}
            className={zoneStyle + (selected === field ? ' bg-cyan-400/5' : '')}
          >
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-pressed={selected === field}
                onClick={() => setTarget(field)}
                className="min-h-10 min-w-0 break-words text-left font-semibold aria-pressed:text-accent-cyan"
              >
                {prompt}
              </button>
              {!locations.length && <span className="text-sm text-slate-400">Drop sources here</span>}
              {locations.map((location) => (
                <span key={location}>
                  <input type="hidden" name={isDescription ? 'descriptions' : 'location-' + index} value={location} />
                  <button
                    type="button"
                    className={button}
                    aria-label={'Remove ' + location + ' from ' + field}
                    onClick={() => assign({ label: location }, field, true)}
                  >
                    {location}<FiX />
                  </button>
                </span>
              ))}
              {isDescription && !locations.includes(codesOnly) && (
                <button type="button" className={button} onClick={() => assign({ label: codesOnly }, field)}>
                  {codesOnly}
                </button>
              )}
            </div>
            {locations.includes('Other') && (
              <label className="mt-2 block text-sm">
                Other source for {field}
                <input name={isDescription ? 'descriptionOther' : 'other-' + index} maxLength={40} placeholder="e.g. Project database" className={input + ' mt-2'} />
              </label>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default function DrawingPath({ disabled, storage, format }) {
  const [path, setPath] = useState({ folders: [], file: [] });
  const [target, setTarget] = useState('folders');
  const [custom, setCustom] = useState('');
  const [error, setError] = useState('');
  const fields = [...new Set([...path.folders, ...path.file])];
  const preview = [...path.folders, path.file.join(' - ')].filter(Boolean).join(' / ');
  const { grip, zone, ghost, over } = useDrawingDrag('path', place);

  function place(item, destination, position) {
    if (disabled) {
      return;
    }

    const next = { folders: [...path.folders], file: [...path.file] };

    if (item.from) {
      next[item.from].splice(item.index, 1);
    }

    if (next[destination].length >= maxParts) {
      setError('Use up to ten parts in each box.');
      return;
    }

    next[destination].splice(position ?? next[destination].length, 0, item.label);
    setPath(next);
    setTarget(destination);
    setError('');
  }

  function addCustom() {
    if (!validLabel(custom)) {
      setError('Enter one short label, such as Details. Leave out links and path separators.');
      return;
    }

    if (path[target].length < maxParts) {
      setCustom('');
    }

    place({ label: custom.trim() }, target);
  }

  return (
    <div className="space-y-4">
      {ghost}
      <div>
        <h4 className="font-semibold">Which folders and file names look familiar?</h4>
        <p className="mt-1 text-sm leading-6 text-slate-300">Drag labels into the boxes in the order you use them. Or select a box and tap a label.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {drawingFields.map((label) => (
          <button key={label} type="button" {...grip({ label }, () => place({ label }, target))} className={button + ' cursor-grab'}>
            <Handle />{label}
          </button>
        ))}
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {targets.map(({ key, label, icon: Icon, hint }) => (
          <div
            key={key}
            role="group"
            aria-label={label + ' order'}
            {...zone(key)}
            className={zoneStyle + (target === key ? ' bg-cyan-400/5' : '')}
          >
            <button
              type="button"
              aria-pressed={key === target}
              onClick={() => setTarget(key)}
              className="flex min-h-10 w-full items-center gap-2 font-semibold aria-pressed:text-accent-cyan"
            >
              <Icon aria-hidden="true" />{label}
            </button>
            {!path[key].length && (
              <button type="button" onClick={() => setTarget(key)} className="block w-full py-1 text-left text-sm text-slate-300">
                Drop labels here
                <span className="mt-1 block text-xs text-slate-400">e.g. {hint}</span>
              </button>
            )}
            <ol className="space-y-2">
              {path[key].map((part, index) => {
                const item = { from: key, index, label: part };
                const hovered = over?.key === key && over.index === index;

                return (
                  <li
                    key={index}
                    data-part={index}
                    className={'flex flex-wrap items-center rounded bg-white/10 text-sm' + (hovered ? ' ring-1 ring-accent-amber' : '')}
                  >
                    <input type="hidden" name={key} value={part} />
                    <span {...grip(item)} className="flex min-h-11 min-w-0 flex-1 cursor-grab items-center gap-2 px-2">
                      <Handle /><span className="min-w-0 break-words">{part}</span>
                    </span>
                    <div className="flex">
                      <button type="button" className={control} disabled={!index} aria-label={'Move ' + part + ' earlier'} onClick={() => place(item, key, index - 1)}><FiChevronUp /></button>
                      <button type="button" className={control} disabled={index === path[key].length - 1} aria-label={'Move ' + part + ' later'} onClick={() => place(item, key, index + 1)}><FiChevronDown /></button>
                      <button
                        type="button"
                        className={control}
                        aria-label={'Remove ' + part}
                        onClick={() => {
                          setPath({ ...path, [key]: path[key].filter((_, i) => i !== index) });
                          setError('');
                        }}
                      >
                        <FiX />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          className={input + ' flex-1'}
          aria-label="Custom label"
          placeholder="Custom label, e.g. Details"
          maxLength={40}
          value={custom}
          onChange={(event) => setCustom(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              addCustom();
            }
          }}
        />
        <button type="button" className={button} onClick={addCustom}><FiPlus />Add to {target === 'folders' ? 'folders' : 'file'}</button>
      </div>
      {error && <p role="alert" className="text-accent-amber">{error}</p>}
      <div aria-live="polite" aria-atomic="true">
        {preview && (
          <div className="space-y-3 rounded border border-white/15 bg-slate-950/60 p-4 text-sm [overflow-wrap:anywhere]">
            <p className="text-accent-amber">Example path · {preview}</p>
            <div className="border-t border-white/10 pt-3">
              <p className="mb-1 font-semibold">Full path <span className="font-normal text-slate-400">· fictional example</span></p>
              <code className="text-accent-cyan">{fullPath(path, storage, format)}</code>
            </div>
          </div>
        )}
      </div>
      <Sources fields={fields} />
    </div>
  );
}
