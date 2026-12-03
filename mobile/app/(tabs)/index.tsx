import React from 'react';
import { View, Text, StyleSheet, ScrollView, useWindowDimensions } from 'react-native';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { ThemedView } from '@/components/themed-view';
import { ThemedText } from '@/components/themed-text';

import dashboardData from '@/assets/pc-monitoring.json';

interface WidgetPosition {
  row: number;
  column: number;
  rowSpan: number;
  columnSpan: number;
}

interface Widget {
  id: string;
  type: string;
  displayName: string;
  position: WidgetPosition;
  config: Record<string, unknown>;
}

interface Dashboard {
  id: string;
  name: string;
  columns: number;
  theme: string;
  widgets: Widget[];
}

const CELL_HEIGHT = 100;
const GAP = 8;
const HORIZONTAL_PADDING = 16;

interface PlacedWidget {
  widget: Widget;
  actualRow: number;
}

function calculateWidgetPositions(widgets: Widget[], columns: number): PlacedWidget[] {
  // Sort widgets by their defined position (row first, then column)
  const sortedWidgets = [...widgets].sort((a, b) => {
    if (a.position.row !== b.position.row) {
      return a.position.row - b.position.row;
    }
    return a.position.column - b.position.column;
  });

  // Grid occupancy map: grid[row][column] = true if occupied
  const grid: boolean[][] = [];

  const ensureGridRows = (maxRow: number) => {
    while (grid.length <= maxRow) {
      grid.push(new Array(columns).fill(false));
    }
  };

  const isAreaFree = (startRow: number, startCol: number, rowSpan: number, colSpan: number): boolean => {
    ensureGridRows(startRow + rowSpan - 1);
    for (let r = startRow; r < startRow + rowSpan; r++) {
      for (let c = startCol; c < startCol + colSpan; c++) {
        if (c >= columns || grid[r][c]) {
          return false;
        }
      }
    }
    return true;
  };

  const occupyArea = (startRow: number, startCol: number, rowSpan: number, colSpan: number) => {
    ensureGridRows(startRow + rowSpan - 1);
    for (let r = startRow; r < startRow + rowSpan; r++) {
      for (let c = startCol; c < startCol + colSpan; c++) {
        grid[r][c] = true;
      }
    }
  };

  const placedWidgets: PlacedWidget[] = [];

  for (const widget of sortedWidgets) {
    const { column, rowSpan, columnSpan } = widget.position;
    let actualRow = widget.position.row;

    // Find first available row starting from the widget's defined row
    while (!isAreaFree(actualRow, column, rowSpan, columnSpan)) {
      actualRow++;
    }

    occupyArea(actualRow, column, rowSpan, columnSpan);
    placedWidgets.push({ widget, actualRow });
  }

  return placedWidgets;
}

export default function MonitoringScreen() {
  const colorScheme = useColorScheme();
  const { width: screenWidth } = useWindowDimensions();
  const dashboard = dashboardData as Dashboard;

  const placedWidgets = calculateWidgetPositions(dashboard.widgets, dashboard.columns);

  const totalRows = Math.max(
    ...placedWidgets.map(pw => pw.actualRow + pw.widget.position.rowSpan)
  );
  const gridHeight = totalRows * CELL_HEIGHT + (totalRows - 1) * GAP;

  const availableWidth = screenWidth - HORIZONTAL_PADDING * 2;
  const cellWidth = (availableWidth - (dashboard.columns - 1) * GAP) / dashboard.columns;

  const isDark = dashboard.theme === 'dark' || colorScheme === 'dark';

  return (
    <ThemedView style={styles.container}>
      <ThemedText type="title" style={styles.title}>{dashboard.name}</ThemedText>
      <ScrollView style={styles.scrollView} contentContainerStyle={styles.scrollContent}>
        <View style={[styles.grid, { height: gridHeight }]}>
          {placedWidgets.map(({ widget, actualRow }) => {
            const { column, rowSpan, columnSpan } = widget.position;

            const left = column * (cellWidth + GAP);
            const top = actualRow * (CELL_HEIGHT + GAP);
            const width = columnSpan * cellWidth + (columnSpan - 1) * GAP;
            const height = rowSpan * CELL_HEIGHT + (rowSpan - 1) * GAP;

            return (
              <View
                key={widget.id}
                style={[
                  styles.widgetCell,
                  isDark ? styles.widgetCellDark : styles.widgetCellLight,
                  {
                    position: 'absolute',
                    left,
                    top,
                    width,
                    height,
                  },
                ]}
              >
                <Text style={[styles.widgetName, isDark ? styles.textDark : styles.textLight]}>
                  {widget.displayName}
                </Text>
                <Text style={[styles.widgetType, isDark ? styles.textMutedDark : styles.textMutedLight]}>
                  {widget.type}
                </Text>
              </View>
            );
          })}
        </View>
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingTop: 60,
    paddingHorizontal: HORIZONTAL_PADDING,
  },
  title: {
    marginBottom: 20,
    textAlign: 'center',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 20,
  },
  grid: {
    position: 'relative',
    width: '100%',
  },
  widgetCell: {
    borderRadius: 12,
    padding: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  widgetCellDark: {
    backgroundColor: '#2a2a2a',
    borderWidth: 1,
    borderColor: '#3a3a3a',
  },
  widgetCellLight: {
    backgroundColor: '#f0f0f0',
    borderWidth: 1,
    borderColor: '#e0e0e0',
  },
  widgetName: {
    fontSize: 18,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  widgetType: {
    fontSize: 12,
    marginTop: 4,
    textAlign: 'center',
  },
  textDark: {
    color: '#ffffff',
  },
  textLight: {
    color: '#000000',
  },
  textMutedDark: {
    color: '#888888',
  },
  textMutedLight: {
    color: '#666666',
  },
});
