import { memo, useMemo } from 'react';
import { View } from 'react-native';

import type { CoveredPart } from '@/lib/covered-bottom';
import { layoutGrid, pageCells } from '@/lib/grid-layout';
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
  covered,
}: {
  page: DashboardPage;
  columns: number;
  rows: number;
  width: number;
  height: number;
  /** The part at the bottom where nothing is drawn. */
  covered?: CoveredPart;
}) {
  const layout = useMemo(() => layoutGrid(page.widgets, columns, rows), [page.widgets, columns, rows]);

  const cells = pageCells({ width, height, columns, rows, gap: GAP, covered });

  return (
    <View style={{ width, height }}>
      {layout.placed.map(({ widget, row, column, rowSpan, columnSpan }) => {
        const Widget = widgetComponent(widget.kind);
        const box = cells.box(row, column, rowSpan, columnSpan);
        return (
          <View
            key={widget.id}
            style={{
              position: 'absolute',
              left: Math.round(box.left),
              top: Math.round(box.top),
            }}>
            <Widget
              widget={widget}
              width={Math.floor(box.width)}
              height={Math.floor(box.height)}
            />
          </View>
        );
      })}
    </View>
  );
});
