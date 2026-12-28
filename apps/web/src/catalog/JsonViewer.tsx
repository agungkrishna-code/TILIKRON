import { useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, ChevronsDown } from 'lucide-react'
import { useL } from '../state'

function Atom({ value }: { value: unknown }) {
  const kind = value === null ? 'null' : typeof value
  return <span className={'tk-atom ' + kind}>{JSON.stringify(value)}</span>
}
function Node({ name, value, depth = 0 }: { name: string; value: unknown; depth?: number }) {
  const [open, setOpen] = useState(depth === 0)
  const [limit, more] = useState(60)
  const l = useL()
  if (value === null || typeof value !== 'object') {
    return (
      <div className="tk-leaf">
        <span>{name}</span>
        {name && '  '}
        <Atom value={value} />
      </div>
    )
  }
  const arr = Array.isArray(value)
  const length = arr ? value.length : Object.keys(value).length
  const keys = !open
    ? []
    : arr
      ? Array.from({ length: Math.min(length, limit) }, (_, i) => String(i))
      : Object.keys(value).slice(0, limit)
  return (
    <div className="tk-node">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? <ChevronDown /> : <ChevronRight />}
        {name || l('Response', 'Respons')}{' '}
        <span>
          {arr ? '[' : '{'}
          {length}
          {arr ? ']' : '}'}
        </span>
      </button>
      {open && (
        <div className="tk-branch">
          {keys.map((key) => (
            <Node
              key={key}
              name={arr ? '[' + key + ']' : key}
              value={(value as Record<string, unknown>)[key]}
              depth={depth + 1}
            />
          ))}
          {length > limit && (
            <button type="button" onClick={() => more((x) => x + 60)}>
              <ChevronsDown />
              {l('Show more', 'Lihat lagi')} ({length - limit})
            </button>
          )}
        </div>
      )}
    </div>
  )
}
export function JsonViewer({ data, tree }: { data: unknown; tree: boolean }) {
  const json = useMemo(() => (tree ? null : JSON.stringify(data, null, 2)), [data, tree])
  return tree ? (
    <div className="tk-tree">
      <Node name="" value={data} />
    </div>
  ) : (
    <pre className="tk-json">{json}</pre>
  )
}
