import { memo, useMemo } from 'react';
import { View } from 'react-native';

import { layoutGrid } from '@/lib/grid-layout';
import type { DashboardPage } from '@/lib/protocol/types';
import { widgetComponent } from '@/widgets/registry';

/** Space between widgets; the editor's grid uses the same (web/admin/src/editor/PhonePreview.tsx). */
export const GAP = 8;

/**
 * One page: the area divided into columns × rows, every widget sized to the cells it covers. Used by the dashboard
 * screen and by the editor's full preview (app/embed.tsx).
 */
export const PageGrid = memo(function PageGrid({
  page,
  columns,
  rows,
  width,
  height,
}: {
  page: DashboardPage;
  columns: number;
  rows: number;
  width: number;
  height: number;
}) {
  const layout = useMemo(() => layoutGrid(page.widgets, columns, rows), [page.widgets, columns, rows]);

  const cellWidth = (width - (columns - 1) * GAP) / columns;
  const cellHeight = (height - (rows - 1) * GAP) / rows;

  return (
    <View style={{ width, height }}>
      {layout.placed.map(({ widget, row, column, rowSpan, columnSpan }) => {
        const Widget = widgetComponent(widget.kind);
        return (
          <View
            key={widget.id}
            style={{
              position: 'absolute',
              left: Math.round(column * (cellWidth + GAP)),
              top: Math.round(row * (cellHeight + GAP)),
            }}>
            <Widget
              widget={widget}
              width={Math.floor(columnSpan * cellWidth + (columnSpan - 1) * GAP)}
              height={Math.floor(rowSpan * cellHeight + (rowSpan - 1) * GAP)}
            />
          </View>
        );
      })}
    </View>
  );
});
