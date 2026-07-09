import { formatValue } from './interpreter'

function NodeBox({ node, isActive, isReturned, isSelected, onSelect }) {
  const sig = `${node.name}(${node.args.map(formatValue).join(', ')})`
  return (
    <button
      type="button"
      className={[
        'rtree-box',
        isReturned ? 'rtree-box--returned' : 'rtree-box--pending',
        isActive ? 'rtree-box--active' : '',
        isSelected ? 'rtree-box--selected' : '',
      ].join(' ').trim()}
      onClick={() => onSelect(node.id)}
    >
      <span className="rtree-sig">{sig}</span>
      <span className="rtree-val">{isReturned ? `= ${formatValue(node.value)}` : '…'}</span>
    </button>
  )
}

export default function CallTree({ node, revealedIds, returnedIds, activeId, selectedId, onSelect }) {
  if (!revealedIds.has(node.id)) return null
  const kids = node.children.filter((c) => revealedIds.has(c.id))
  return (
    <div className="rtree-li">
      <NodeBox
        node={node}
        isActive={node.id === activeId}
        isReturned={returnedIds.has(node.id)}
        isSelected={node.id === selectedId}
        onSelect={onSelect}
      />
      {kids.length > 0 && (
        <div className="rtree-ul">
          {kids.map((c) => (
            <CallTree
              key={c.id}
              node={c}
              revealedIds={revealedIds}
              returnedIds={returnedIds}
              activeId={activeId}
              selectedId={selectedId}
              onSelect={onSelect}
            />
          ))}
        </div>
      )}
    </div>
  )
}
