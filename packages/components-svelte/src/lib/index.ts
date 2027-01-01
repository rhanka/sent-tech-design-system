export { default as Accordion } from "./Accordion.svelte";
export { default as AppHeader } from "./AppHeader.svelte";
export type { AppHeaderProps } from "./AppHeader.svelte";
export { default as AppChrome } from "./AppChrome.svelte";
export type {
  AppChromeProps,
  ChromeAction,
  AppChromeNavItem,
  AppChromeThemeOption,
  AppChromeColorMode,
  AppChromeLocale
} from "./AppChrome.svelte";
export { default as LanguageToggle } from "./LanguageToggle.svelte";
export type { LanguageToggleProps, LanguageToggleLocale } from "./LanguageToggle.svelte";
export { default as LoginScreen } from "./LoginScreen.svelte";
export type { LoginScreenProps } from "./LoginScreen.svelte";
export type { LoginLabels, LoginLocale, LoginProvider } from "./login-screen.js";
export { default as IdentityMenu, identityInitial } from "./IdentityMenu.svelte";
export type { IdentityMenuProps, IdentityUser } from "./IdentityMenu.svelte";
export { default as BulletChart } from "./BulletChart.svelte";
export { default as MarimekkoChart } from "./MarimekkoChart.svelte";
export { default as ParallelCoordinatesChart } from "./ParallelCoordinatesChart.svelte";
export { default as CandlestickChart } from "./CandlestickChart.svelte";
export { default as OHLCChart } from "./OHLCChart.svelte";
export { default as HLCChart } from "./HLCChart.svelte";
export { default as HollowCandlestickChart } from "./HollowCandlestickChart.svelte";
export { default as HeikinAshiChart } from "./HeikinAshiChart.svelte";
export { default as TimelineChart } from "./TimelineChart.svelte";
export { default as GanttChart } from "./GanttChart.svelte";
export { default as StreamgraphChart } from "./StreamgraphChart.svelte";
export { default as CalendarHeatmapChart } from "./CalendarHeatmapChart.svelte";
export { default as BumpChart } from "./BumpChart.svelte";
export { default as LollipopChart } from "./LollipopChart.svelte";
export { default as ColumnRangeChart } from "./ColumnRangeChart.svelte";
export { default as ParetoChart } from "./ParetoChart.svelte";
export { default as StepLineChart } from "./StepLineChart.svelte";
export type { StepLineChartTone, StepLineChartDatum } from "./StepLineChart.svelte";
export { default as DivergentBarChart } from "./DivergentBarChart.svelte";
export type { DivergentBarChartTone, DivergentBarChartDatum } from "./DivergentBarChart.svelte";
export { default as ChordDiagram } from "./ChordDiagram.svelte";
export type { ChordDiagramTone, ChordDiagramFlow } from "./ChordDiagram.svelte";
export { default as DependencyWheelChart } from "./DependencyWheelChart.svelte";
export type { DependencyWheelChartTone, DependencyWheelChartLink } from "./DependencyWheelChart.svelte";
export { default as ArcDiagramChart } from "./ArcDiagramChart.svelte";
export type { ArcDiagramChartTone, ArcDiagramChartLink } from "./ArcDiagramChart.svelte";
export { default as PackedBubblesChart } from "./PackedBubblesChart.svelte";
export type { PackedBubblesChartTone, PackedBubblesChartDatum } from "./PackedBubblesChart.svelte";
export { default as Alert } from "./Alert.svelte";
export { default as AreaChart } from "./AreaChart.svelte";
export { default as AreaRangeChart } from "./AreaRangeChart.svelte";
export { default as AreaSplineRangeChart } from "./AreaSplineRangeChart.svelte";
export { default as ColumnPyramidChart } from "./ColumnPyramidChart.svelte";
export { default as PolygonChart } from "./PolygonChart.svelte";
export { default as TileMapChart } from "./TileMapChart.svelte";
export { default as DumbbellChart } from "./DumbbellChart.svelte";
export { default as ErrorBarChart } from "./ErrorBarChart.svelte";
export { default as BellCurveChart } from "./BellCurveChart.svelte";
export { default as AspectRatio } from "./AspectRatio.svelte";
export { default as Autosave } from "./Autosave.svelte";
export { default as Avatar } from "./Avatar.svelte";
export { default as AvatarGroup } from "./AvatarGroup.svelte";
export { default as Badge } from "./Badge.svelte";
export { default as BarChart } from "./BarChart.svelte";
export { default as BackToTop } from "./BackToTop.svelte";
export { default as BoxPlotChart } from "./BoxPlotChart.svelte";
export { default as Breadcrumb } from "./Breadcrumb.svelte";
export { default as Button } from "./Button.svelte";
export { default as ButtonGroup } from "./ButtonGroup.svelte";
export { default as Calendar } from "./Calendar.svelte";
export { default as Card } from "./Card.svelte";
export { default as ChatMessage } from "./ChatMessage.svelte";
export { default as ChatComposer } from "./ChatComposer.svelte";
export { default as ChatThread } from "./ChatThread.svelte";
export { focusChatThread } from "./chat-thread-focus.js";
export { default as ChatToolCall } from "./ChatToolCall.svelte";
export { default as ChatPermissionRequest } from "./ChatPermissionRequest.svelte";
export { default as ChatTerminalOutput } from "./ChatTerminalOutput.svelte";
export { default as ChatSessionList } from "./ChatSessionList.svelte";
export { default as ChatCodeWorkspace } from "./ChatCodeWorkspace.svelte";
export { default as ChatQuestion } from "./ChatQuestion.svelte";
export {
  CHAT_QUESTION_LABELS_FR,
  DEFAULT_CHAT_QUESTION_LABELS,
  buildChatQuestionAnswers,
  chatQuestionFallback,
  initialChatQuestionValues,
  resolveChatQuestionLabels,
  validateChatQuestionField
} from "./chat-code.js";
export {
  DEFAULT_PERMISSION_CHOICES,
  DEFAULT_PERMISSION_LABELS,
  PERMISSION_LABELS_FR,
  analyzePermissionRequest,
  resolvePermissionLabels,
  DEFAULT_SESSION_STATUS_LABELS,
  DEFAULT_SESSION_STATUS_TONES,
  DEFAULT_TOOL_CALL_STATUS_LABELS
} from "./chat-code.js";
export { default as MessageActions } from "./MessageActions.svelte";
export { default as StreamingMessage } from "./StreamingMessage.svelte";
export { default as MessageStatusBadge } from "./MessageStatusBadge.svelte";
export { default as Checkbox } from "./Checkbox.svelte";
export { default as CheckboxGroup } from "./CheckboxGroup.svelte";
export { default as CodeSnippet } from "./CodeSnippet.svelte";
export { default as Collapsible } from "./Collapsible.svelte";
export { default as Col } from "./Col.svelte";
export { default as Combobox } from "./Combobox.svelte";
export { default as ComboChart } from "./ComboChart.svelte";
export { default as Container } from "./Container.svelte";
// Site marketing primitives (Svelte-first; React/Vue/Angular = recorded parity gaps).
export { default as Hero } from "./Hero.svelte";
export type { HeroProps, HeroSize, HeroAlign } from "./Hero.svelte";
export { default as Section } from "./Section.svelte";
export type { SectionProps, SectionTone, SectionSpacing, SectionAlign } from "./Section.svelte";
export { default as ContentSwitcher } from "./ContentSwitcher.svelte";
export { default as CopyButton } from "./CopyButton.svelte";
export { default as DataImage } from "./DataImage.svelte";
export { default as DataTable } from "./DataTable.svelte";
export { default as DashboardGrid } from "./DashboardGrid.svelte";
export { default as DatePicker } from "./DatePicker.svelte";
export { default as DecisionDossier } from "./DecisionDossier.svelte";
export type { DecisionDossierProps } from "./DecisionDossier.svelte";
export { browserDossierStorage } from "./decision-dossier.js";
export type { DossierComponentMap, DossierVisualProps } from "./decision-dossier.js";
export { default as DiagramCard } from "./DiagramCard.svelte";
export type { DiagramCardProps } from "./DiagramCard.svelte";
export { default as DiagramZone } from "./DiagramZone.svelte";
export type { DiagramZoneProps } from "./DiagramZone.svelte";
export type {
  DiagramCardToggle,
  DiagramGlyphPaths,
  DiagramZoneToggle,
  ZoneDiagnostic,
  ZoneChildSpec,
} from "./diagramCardModel.js";
export { default as DiagramSceneFigure } from "./DiagramSceneFigure.svelte";
export type {
  DiagramEditorAttachment,
  DiagramEditorLoaded,
  DiagramEditorProfile,
  DiagramEditorSlotContext,
  DiagramSceneCamera,
  DiagramSceneEditingCapability,
  DiagramSceneFigureLabels,
  DiagramSceneFigureProps,
} from "./DiagramSceneFigure.svelte";
export { dossierDiagramPreset, dossierLayoutComposition } from "./diagramDossierPreset.js";
export type { DossierDiagramPreset, DossierLayoutComposition } from "./diagramDossierPreset.js";
export type {
  SceneDocument,
  SceneOccurrenceRef,
  ScenePresentation,
  SceneView,
} from "@sentropic/diagram-canvas/diagramSceneModel";
export { default as Divider } from "./Divider.svelte";
export { default as DonutChart } from "./DonutChart.svelte";
export { default as Drawer } from "./Drawer.svelte";
export { default as Dropdown } from "./Dropdown.svelte";
export { default as Embed } from "./Embed.svelte";
export { default as EmptyState } from "./EmptyState.svelte";
export { default as ErrorSummary } from "./ErrorSummary.svelte";
export { default as FileUploader } from "./FileUploader.svelte";
export { default as FilterBar } from "./FilterBar.svelte";
export { default as FilterPill } from "./FilterPill.svelte";
export { default as Flex } from "./Flex.svelte";
export { default as Footer } from "./Footer.svelte";
export { default as ForceGraph } from "./ForceGraph.svelte";
export { default as GraphLegend } from "./GraphLegend.svelte";
export type { GraphLegendProps, GraphLegendSize, GraphLegendVariant } from "./GraphLegend.svelte";
export { default as Grid } from "./Grid.svelte";
export { default as Form } from "./Form.svelte";
export { default as FormGroup } from "./FormGroup.svelte";
export { default as FunnelChart } from "./FunnelChart.svelte";
export { default as GaugeChart } from "./GaugeChart.svelte";
export { default as SolidGaugeChart } from "./SolidGaugeChart.svelte";
export { default as StateTimelineChart } from "./StateTimelineChart.svelte";
export { default as StatusHistoryChart } from "./StatusHistoryChart.svelte";
export { default as EventFeedPanel } from "./EventFeedPanel.svelte";
export { default as VectorFieldChart } from "./VectorFieldChart.svelte";
export { default as ContourChart } from "./ContourChart.svelte";
export { default as WindBarbChart } from "./WindBarbChart.svelte";
export { default as RenkoChart } from "./RenkoChart.svelte";
export { default as PointAndFigureChart } from "./PointAndFigureChart.svelte";
export { default as WaffleChart } from "./WaffleChart.svelte";
export { default as ColorSwatch } from "./ColorSwatch.svelte";
export { default as ColorScaleBar } from "./ColorScaleBar.svelte";
export { default as Overline } from "./Overline.svelte";
export { default as StatusDot } from "./StatusDot.svelte";
export { default as NavActionStack } from "./NavActionStack.svelte";
export { default as NavItem } from "./NavItem.svelte";
export { default as NavSection } from "./NavSection.svelte";
export { default as AgentRow } from "./AgentRow.svelte";
export { mostSevereDecision } from "./AgentRow.svelte";
export type { AgentRowDecision, AgentRowStatus, AgentRowProps } from "./AgentRow.svelte";
export { default as PaneSign } from "./PaneSign.svelte";
export type { DecisionSignLabels, PaneSignLabels, PaneSignState } from "./PaneSign.svelte";
export { default as ScopePanel } from "./ScopePanel.svelte";
export type {
  ScopeKind,
  ScopeRef,
  ScopeTab,
  ScopeDecisionSeverity,
  ScopeDecision,
  ScopeTrackingItem,
  ScopeSourceState,
  ScopePanelProps
} from "./ScopePanel.svelte";
export { default as Timeline } from "./Timeline.svelte";
export { default as StatusMatrixTimeline } from "./StatusMatrixTimeline.svelte";
export { default as SwimlaneTimeline } from "./SwimlaneTimeline.svelte";
export { default as RibbonChart } from "./RibbonChart.svelte";
export { default as AnomalySwimLaneChart } from "./AnomalySwimLaneChart.svelte";
export { default as FlamegraphChart } from "./FlamegraphChart.svelte";
export { default as TraceWaterfallChart } from "./TraceWaterfallChart.svelte";
export { default as DecompositionTreeChart } from "./DecompositionTreeChart.svelte";
export { default as Density2DChart } from "./Density2DChart.svelte";
export { default as GeoChart } from "./GeoChart.svelte";
export { default as Header } from "./Header.svelte";
export { hostReady } from "./host-bridge.js";
export { default as HeatmapChart } from "./HeatmapChart.svelte";
export { default as Hidden } from "./Hidden.svelte";
export { default as Highlight } from "./Highlight.svelte";
export { default as HistogramChart } from "./HistogramChart.svelte";
export { default as DisplaySettings } from "./DisplaySettings.svelte";
export { default as MediaContent } from "./MediaContent.svelte";
export { default as Transcription } from "./Transcription.svelte";
export { default as TimeRangePicker } from "./TimeRangePicker.svelte";
export {
  DEFAULT_TIME_RANGE_PRESETS,
  parsePresetMs,
  resolveRelative,
  splitAbsolute,
  composeAbsolute,
  formatPresetLabel,
  formatTriggerLabel,
} from "./timeRange.js";
export type {
  TimeRange,
  TimeRangeMode,
  TimeRangePreset,
  AbsoluteDraft,
  AbsoluteSplit,
} from "./timeRange.js";
export { default as Icon } from "./Icon.svelte";
export { ICONS, ICON_NAMES } from "./icons.js";
export type { IconGlyph, IconName } from "./icons.js";
export { default as IconButton } from "./IconButton.svelte";
export { default as LabelledIconButton } from "./LabelledIconButton.svelte";
export type { LabelledIconButtonProps } from "./LabelledIconButton.svelte";
export { default as Inline } from "./Inline.svelte";
export { default as InlineLoading } from "./InlineLoading.svelte";
export { default as Input } from "./Input.svelte";
export { default as KpiCard } from "./KpiCard.svelte";
export { default as ConfigItemCard } from "./ConfigItemCard.svelte";
export type {
  ConfigItemCardProps,
  ConfigItem,
  ConfigItemSourceLevel
} from "./ConfigItemCard.svelte";
export { default as FieldCard } from "./FieldCard.svelte";
export type {
  FieldCardProps,
  FieldCardVariant,
  FieldCardTone
} from "./FieldCard.svelte";
export { default as ScoreCard } from "./ScoreCard.svelte";
export type { ScoreCardProps, ScoreCardType, ScoreCardSize } from "./ScoreCard.svelte";
export { default as LanguageSelector } from "./LanguageSelector.svelte";
export { default as LikertScale } from "./LikertScale.svelte";
export type {
  LikertScaleKind,
  LikertScaleOption,
  LikertScaleLayout,
  LikertScaleProps
} from "./LikertScale.svelte";
export { default as LineChart } from "./LineChart.svelte";
export { default as Link } from "./Link.svelte";
export { default as LoadingState } from "./LoadingState.svelte";
export { default as Menu } from "./Menu.svelte";
export { default as MenuPopover } from "./MenuPopover.svelte";
export { default as MenuTriggerButton } from "./MenuTriggerButton.svelte";
export { default as Modal } from "./Modal.svelte";
export { default as ConfirmDialog } from "./ConfirmDialog.svelte";
export type { ConfirmDialogProps } from "./ConfirmDialog.svelte";
export { default as Notification } from "./Notification.svelte";
export { default as MultiSelect } from "./MultiSelect.svelte";
export { default as NumberInput } from "./NumberInput.svelte";
export { default as OrderedList } from "./OrderedList.svelte";
export { default as OverflowMenu } from "./OverflowMenu.svelte";
export { default as Pagination } from "./Pagination.svelte";
export { default as LevelMap } from "./LevelMap.svelte";
export type { LevelMapChapter, LevelMapLabels, LevelMapLevel, LevelMapProps, LevelMapReward } from "./LevelMap.svelte";
export { default as PaginationNav } from "./PaginationNav.svelte";
export { default as PasswordInput } from "./PasswordInput.svelte";
export { default as Popover } from "./Popover.svelte";
export { default as Popper } from "./Popper.svelte";
export { default as Portal } from "./Portal.svelte";
export { default as ProgressBar } from "./ProgressBar.svelte";
export { default as ProgressIndicator } from "./ProgressIndicator.svelte";
export { default as Quote } from "./Quote.svelte";
export { default as Radio } from "./Radio.svelte";
export { default as RadioGroup } from "./RadioGroup.svelte";
export { default as RadarChart } from "./RadarChart.svelte";
export { default as Rating } from "./Rating.svelte";
export { default as RoseChart } from "./RoseChart.svelte";
export { default as ItemChart } from "./ItemChart.svelte";
export { default as VariablePieChart } from "./VariablePieChart.svelte";
export { default as VennChart } from "./VennChart.svelte";
export { default as Row } from "./Row.svelte";
export { default as ScatterPlot } from "./ScatterPlot.svelte";
export { default as PriorityMatrix } from "./PriorityMatrix.svelte";
export { default as Search } from "./Search.svelte";
export { default as Select } from "./Select.svelte";
export { default as SelectableRow } from "./SelectableRow.svelte";
export { default as SelectionChip } from "./SelectionChip.svelte";
export { default as SelectableList } from "./SelectableList.svelte";
export { default as SideNav } from "./SideNav.svelte";
export { default as NavShell } from "./NavShell.svelte";
export type { NavShellSide, NavShellVariant } from "./NavShell.svelte";
export { default as NavRail } from "./NavRail.svelte";
export type { NavRailItem, NavRailProps } from "./NavRail.svelte";
export { default as NavDrawer } from "./NavDrawer.svelte";
export type { NavDrawerProps } from "./NavDrawer.svelte";
export { default as ContextPanel } from "./ContextPanel.svelte";
export type { ContextPanelProps } from "./ContextPanel.svelte";
export { default as UtilityPanel } from "./UtilityPanel.svelte";
export type { UtilityPanelMode, UtilityPanelProps, UtilityPanelSide } from "./UtilityPanel.svelte";
export { default as PanelStack, PANEL_STACK_MAX_SECTIONS } from "./PanelStack.svelte";
export type { PanelStackShape, PanelStackProps } from "./PanelStack.svelte";
export { default as PanelSection } from "./PanelSection.svelte";
export type { PanelSectionProps } from "./PanelSection.svelte";
export { default as SkeletonText } from "./SkeletonText.svelte";
export { default as SkipLink } from "./SkipLink.svelte";
export { default as SlideIndicator } from "./SlideIndicator.svelte";
export { default as Slider } from "./Slider.svelte";
export { default as RangeSlider } from "./RangeSlider.svelte";
export { default as SankeyChart } from "./SankeyChart.svelte";
export { default as Stack } from "./Stack.svelte";
export { default as Stepper } from "./Stepper.svelte";
export { default as SurveyQuestionCard } from "./SurveyQuestionCard.svelte";
export type {
  SurveyQuestionCardProps,
  SurveyQuestionScope,
} from "./SurveyQuestionCard.svelte";
export { default as SurveyNav } from "./SurveyNav.svelte";
export type { SurveyNavProps } from "./SurveyNav.svelte";
export { default as SurveyPrivacyNotice } from "./SurveyPrivacyNotice.svelte";
export type {
  SurveyPrivacyNoticeMode,
  SurveyPrivacyNoticeProps
} from "./SurveyPrivacyNotice.svelte";
export { default as Sparkline } from "./Sparkline.svelte";
export { default as StackedBarChart } from "./StackedBarChart.svelte";
export { default as StructuredList } from "./StructuredList.svelte";
export { default as SunburstChart } from "./SunburstChart.svelte";
export { default as SurveyResults } from "./SurveyResults.svelte";
export type {
  SanitizedSurveyGraph,
  SurveyAggregateFunnel,
  SurveyAggregateGraph,
  SurveyAggregateOption,
  SurveyAggregateQuestion,
  SurveyAggregateSnapshot,
  SurveyAggregateSummary,
  SurveyAggregateWord,
  SurveyGraphEdge,
  SurveyGraphFamily,
  SurveyGraphNode,
  SurveyLocalizedText,
  SurveyResultsDensity,
  SurveyResultsLabels,
  SurveyResultsLocale,
  SurveyResultsProps,
  SurveyResultsSegment,
  SurveySegmentBarGroup,
  SurveySnapshotStatus
} from "./SurveyResults.svelte";
export { default as Switch } from "./Switch.svelte";
export { default as Table } from "./Table.svelte";
export { default as Tabs } from "./Tabs.svelte";
export { default as Tag } from "./Tag.svelte";
export { default as ThemeProvider } from "./ThemeProvider.svelte";
// App-shell : composant de chrome applicatif (compose Header/Menu/Button du DS).
// Ex-paquet @sentropic/app-shell, replié ici — c'est un composant comme un autre ;
// seul son contrat `SiteConfig` (data) est agnostique et réexporté ci-dessous.
export { default as AppShell } from "./AppShell.svelte";
export type { AppShellPanelCollapse, AppShellPanelKey, AppShellProps, AppShellUtilityMode, AppShellUtilitySide, AppShellVariant } from "./AppShell.svelte";
export { default as IdentityButton } from "./IdentityButton.svelte";
export type {
  SiteConfig,
  SiteNavItem,
  ThemeOption,
  ColorMode,
  ActionMode,
  SiteHeaderBackground,
  SiteHeaderBackgroundMode,
  SiteMobileMenu
} from "./site-config.js";
export { SITE_CONFIG_SCHEMA_VERSION, SHELL_TOKEN_CONTRACT } from "./site-config.js";
export { default as Textarea } from "./Textarea.svelte";
export { default as TimePicker } from "./TimePicker.svelte";
export { default as Tile } from "./Tile.svelte";
export { default as TileGroup } from "./TileGroup.svelte";
export { default as Toast } from "./Toast.svelte";
export { default as Toggle } from "./Toggle.svelte";
export { default as Toggletip } from "./Toggletip.svelte";
export { default as Tooltip } from "./Tooltip.svelte";
export { default as Typography } from "./Typography.svelte";
export { default as TableOfContents } from "./TableOfContents.svelte";
export { default as TreemapChart } from "./TreemapChart.svelte";
export { default as WordCloudChart } from "./WordCloudChart.svelte";
export { default as OrganizationChart } from "./OrganizationChart.svelte";
export { default as TreegraphChart } from "./TreegraphChart.svelte";
export { default as TreeView } from "./TreeView.svelte";

// Ontology Explorer (design §1.A, §1.C, §1.E) — Lot 1: shell, tree, inspector,
// entity card and hover card. The framework-free halves live in diagram-canvas.
export { default as OntologyExplorerShell } from "./OntologyExplorerShell.svelte";
export { DEFAULT_EXPLORER_LABELS } from "./OntologyExplorerShell.svelte";
export { default as ExplorerTree } from "./ExplorerTree.svelte";
export { DEFAULT_EXPLORER_TREE_LABELS } from "./ExplorerTree.svelte";
export { default as EntityInspector } from "./EntityInspector.svelte";
export { DEFAULT_INSPECTOR_LABELS } from "./EntityInspector.svelte";
export { default as EntityCard } from "./EntityCard.svelte";
export { DEFAULT_ENTITY_CARD_LABELS } from "./EntityCard.svelte";
export { default as HoverCard } from "./HoverCard.svelte";
export { DEFAULT_HOVER_CARD_LABELS } from "./HoverCard.svelte";
export { default as UnorderedList } from "./UnorderedList.svelte";
export { default as ViolinChart } from "./ViolinChart.svelte";
export { default as WaterfallChart } from "./WaterfallChart.svelte";
export type { AccordionItem } from "./Accordion.svelte";
export type { AreaChartDatum, AreaChartTone } from "./AreaChart.svelte";
export type { AreaRangeChartDatum, AreaRangeChartTone } from "./AreaRangeChart.svelte";
export type { AreaSplineRangeChartDatum, AreaSplineRangeChartTone } from "./AreaSplineRangeChart.svelte";
export type { ColumnPyramidChartTone, ColumnPyramidChartDatum } from "./ColumnPyramidChart.svelte";
export type { PolygonChartPoint, PolygonChartTone } from "./PolygonChart.svelte";
export type { TileMapChartTile } from "./TileMapChart.svelte";
export type { DumbbellChartDatum, DumbbellChartTone } from "./DumbbellChart.svelte";
export type { ErrorBarChartDatum, ErrorBarChartTone } from "./ErrorBarChart.svelte";
export type { BellCurveChartTone } from "./BellCurveChart.svelte";
export type { BarChartDatum, BarChartLabelPlacement, BarChartTone } from "./BarChart.svelte";
export type { BoxPlotChartDatum, BoxPlotChartTone } from "./BoxPlotChart.svelte";
export type { HeatmapChartDatum, HeatmapChartScale, HeatmapChartTone } from "./HeatmapChart.svelte";
export type { DashboardGridProps, DashboardGridTile } from "./DashboardGrid.svelte";
export type { HistogramChartDatum, HistogramChartTone } from "./HistogramChart.svelte";
export type { RadarChartSeries, RadarChartTone } from "./RadarChart.svelte";
export type { RoseChartDatum, RoseChartTone } from "./RoseChart.svelte";
export type { ItemChartDatum, ItemChartTone } from "./ItemChart.svelte";
export type { VariablePieChartDatum, VariablePieChartTone } from "./VariablePieChart.svelte";
export type { VennChartArea, VennChartProps, VennChartTone } from "./VennChart.svelte";
export type { SankeyChartLink, SankeyChartNode, SankeyChartTone } from "./SankeyChart.svelte";
export type { SunburstChartDatum, SunburstChartTone } from "./SunburstChart.svelte";
export type { ScatterPlotDatum, ScatterPlotTone, ScatterPlotCentroid } from "./ScatterPlot.svelte";
export type { PriorityMatrixDatum, PriorityMatrixTone } from "./PriorityMatrix.svelte";
export type { StackedBarDatum, StackedBarSegment, StackedBarTone } from "./StackedBarChart.svelte";
export type { LineChartDatum, LineChartTone } from "./LineChart.svelte";
export type { ChartOverlayTone, ChartReferenceLine, ChartBand, ChartGoalLine, ChartScale } from "./LineChart.svelte";
export type { ChartAnnotation, ChartAnnotationMarker } from "./chartAnnotations.js";
export type { DataLabelsProp, DataLabelsOptions, DataLabelPosition } from "./chartDataLabels.js";
export type {
  ComboChartTone,
  ComboChartBarSeries,
  ComboChartLineSeries
} from "./ComboChart.svelte";
export type {
  GaugeChartTone,
  GaugeChartThreshold,
  GaugeChartFormat
} from "./GaugeChart.svelte";
export type {
  SolidGaugeTone,
  SolidGaugeThreshold,
  SolidGaugeFormat
} from "./SolidGaugeChart.svelte";
export type {
  StateTimelineTone,
  StateTimelineSegment,
  StateTimelineSeries
} from "./StateTimelineChart.svelte";
export type {
  StatusHistoryTone,
  StatusHistoryBucket,
  StatusHistorySeries
} from "./StatusHistoryChart.svelte";
export type {
  EventFeedPanelProps,
  EventFeedPanelSeverity,
  EventFeedPanelEvent
} from "./EventFeedPanel.svelte";
export type {
  VectorFieldChartProps,
  VectorFieldChartTone,
  VectorFieldChartDatum
} from "./VectorFieldChart.svelte";
export type {
  ContourChartProps,
  ContourChartTone,
  ContourChartDatum,
  ContourChartScale
} from "./ContourChart.svelte";
export type {
  WindBarbChartProps,
  WindBarbChartTone,
  WindBarbChartDatum
} from "./WindBarbChart.svelte";
export type {
  RenkoChartProps,
  RenkoChartDirection,
  RenkoChartDatum
} from "./RenkoChart.svelte";
export type {
  PointAndFigureChartProps,
  PointAndFigureChartMark,
  PointAndFigureChartDatum
} from "./PointAndFigureChart.svelte";
export type {
  WaffleTone,
  WaffleChartDatum
} from "./WaffleChart.svelte";
export type { ColorSwatchShape } from "./ColorSwatch.svelte";
export type { ColorScaleBarOrientation } from "./ColorScaleBar.svelte";
export type { OverlineAs } from "./Overline.svelte";
export type { StatusDotTone } from "./StatusDot.svelte";
export type {
  NavAction,
  NavActionKind,
  NavActionDangerZone,
  NavActionStackOrientation
} from "./NavActionStack.svelte";
export type { NavItemDepth, NavItemStatus, NavItemSwatch, NavItemProps } from "./NavItem.svelte";
export type { NavSectionHeadingLevel } from "./NavSection.svelte";
export type { TimelineItem, TimelineTone, TimelineOrientation } from "./Timeline.svelte";
export type {
  StatusMatrixTimelineProps,
  StatusMatrixTimelineStatus,
  StatusMatrixTimelineMoment,
  StatusMatrixTimelineLane,
  StatusMatrixTimelineEntry,
  StatusMatrixTimelineLocale
} from "./StatusMatrixTimeline.svelte";
export type {
  SwimlaneTimelineProps,
  SwimlaneTimelineStatus,
  SwimlaneTimelineMoment,
  SwimlaneTimelineLane,
  SwimlaneTimelineEntry,
  SwimlaneTimelineLocale,
  SwimlaneTimelineVariant
} from "./SwimlaneTimeline.svelte";
export type { TimelineEntry, TimelineLane, TimelineLocale, TimelineMarkStatus, TimelineMoment } from "./timelineStatus.js";
export type {
  RibbonChartTone,
  RibbonChartDatum
} from "./RibbonChart.svelte";
export type {
  AnomalySwimLaneTone,
  AnomalySwimLaneBucket,
  AnomalySwimLaneSeries,
  AnomalySwimLaneChartScale
} from "./AnomalySwimLaneChart.svelte";
export type { FlamegraphNode } from "./FlamegraphChart.svelte";
export type { TraceSpan } from "./TraceWaterfallChart.svelte";
export type {
  DecompositionTreeNode,
  DecompositionTreeLevel,
  DecompositionTreeData
} from "./DecompositionTreeChart.svelte";
export type { Density2DTone, Density2DPoint, Density2DChartScale } from "./Density2DChart.svelte";
export type { FunnelChartTone, FunnelChartDatum } from "./FunnelChart.svelte";
export type { ViolinChartDatum, ViolinChartTone } from "./ViolinChart.svelte";
export type { WaterfallType, WaterfallChartDatum } from "./WaterfallChart.svelte";
export type { BulletChartDatum } from "./BulletChart.svelte";
export type { MarimekkoChartTone, MarimekkoChartSegment, MarimekkoChartDatum } from "./MarimekkoChart.svelte";
export type { ParallelCoordinatesChartTone, ParallelAxis } from "./ParallelCoordinatesChart.svelte";
export type { CandlestickChartDatum } from "./CandlestickChart.svelte";
export type { OHLCChartDatum } from "./OHLCChart.svelte";
export type { HLCChartDatum } from "./HLCChart.svelte";
export type { HollowCandlestickChartDatum } from "./HollowCandlestickChart.svelte";
export type { HeikinAshiChartDatum } from "./HeikinAshiChart.svelte";
export type { TimelineChartTone, TimelineChartEvent } from "./TimelineChart.svelte";
export type { GanttChartTask } from "./GanttChart.svelte";
export type { StreamgraphChartDatum, StreamgraphChartSeriesValue, StreamgraphChartTone } from "./StreamgraphChart.svelte";
export type { CalendarHeatmapChartDatum, CalendarHeatmapChartScale } from "./CalendarHeatmapChart.svelte";
export type { BumpChartTone, BumpChartSeries } from "./BumpChart.svelte";
export type { LollipopChartTone, LollipopChartDatum } from "./LollipopChart.svelte";
export type { ColumnRangeChartTone, ColumnRangeChartDatum } from "./ColumnRangeChart.svelte";
export type { ParetoChartTone, ParetoChartDatum } from "./ParetoChart.svelte";
export type {
  TreemapChartTone,
  TreemapChartDatum,
  TreemapTiling
} from "./TreemapChart.svelte";
export type {
  WordCloudChartTone,
  WordCloudChartWord
} from "./WordCloudChart.svelte";
export type { OrganizationChartTone, OrganizationChartNode } from "./OrganizationChart.svelte";
export type { TreegraphChartTone, TreegraphChartNode } from "./TreegraphChart.svelte";
export type {
  KpiCardSize,
  KpiCardTrend,
  KpiCardFormat,
  KpiCardDeltaFormat,
  KpiCardTone
} from "./KpiCard.svelte";
export type { BreadcrumbItem } from "./Breadcrumb.svelte";
export type { ChatMessageRole, ChatMessageStatus, ChatMessageVariant } from "./ChatMessage.svelte";
export type {
  ChatQuestionAction,
  ChatQuestionActionKind,
  ChatQuestionAnswer,
  ChatQuestionFallbackReason,
  ChatQuestionField,
  ChatQuestionFieldType,
  ChatQuestionIntent,
  ChatQuestionLabelOverrides,
  ChatQuestionLabels,
  ChatQuestionOption,
  ChatQuestionOutcome,
  ChatQuestionProperties,
  ChatQuestionValue
} from "./chat-code.js";
export type {
  ChatApprovalState,
  ChatCodeIntentMap,
  ChatCodePane,
  ChatCodeWorkspaceProperties,
  ChatComposerProperties,
  ChatMessageProperties,
  ChatPermissionProperties,
  ChatSessionListProperties,
  ChatTerminalProperties,
  ChatThreadProperties,
  ChatToolCallProperties,
  ChatCodeTone,
  ChatMessageBlock,
  ChatPermissionAnalysis,
  ChatPermissionChoice,
  ChatPermissionChoiceLabels,
  ChatPermissionChoiceVariant,
  ChatPermissionEffect,
  ChatPermissionFallbackReason,
  ChatPermissionLabelOverrides,
  ChatPermissionLabels,
  ChatPermissionLifetime,
  ChatPermissionOutcome,
  ChatPermissionPersistence,
  ChatPermissionRequestInput,
  ChatPermissionResolvedChoice,
  ChatPermissionReviewCancel,
  ChatSession,
  ChatSessionGroup,
  ChatSessionStatus,
  ChatToolCallStatus,
  ChatToolCallStatusInput
} from "./chat-code.js";
export type { MessageAction, MessageActionVariant } from "./MessageActions.svelte";
export type { StreamingMessageEvent, StreamingMessageMode } from "./StreamingMessage.svelte";
export type { ComboboxOption } from "./Combobox.svelte";
export type {
  DataTableColumn,
  DataTableRow,
  DataTableSelectMode,
  DataTableSort
} from "./DataTable.svelte";
export type { CellDecoration, CellDecorationIntent } from "./cellDecoration.js";
export type { DatePickerRange } from "./DatePicker.svelte";
export type { RatingSize } from "./Rating.svelte";
export type { TimePickerFormat } from "./TimePicker.svelte";
export type { CalendarValue } from "./Calendar.svelte";
export type { SlideIndicatorVariant } from "./SlideIndicator.svelte";
export type { AutosaveStatus, AutosaveLabels } from "./Autosave.svelte";
export type { DataImageFit } from "./DataImage.svelte";
export type { DonutChartDatum, DonutChartTone } from "./DonutChart.svelte";
export type { ForceGraphNode, ForceGraphEdge, ForceGraphTone, ForceGraphNodeShape, ForceGraphEdgeDash, ForceGraphLegendEntry } from "./ForceGraph.svelte";
export { nodeShapePath, edgeDashArray } from "./ForceGraph.svelte";
export type {
  GeoChartTone,
  GeoChartCoordinate,
  GeoChartBounds,
  GeoChartProjection,
  GeoChartGeometryType,
  GeoChartGeometry,
  GeoChartFeature,
  GeoChartPoint,
  GeoChartFlow,
  GeoChartGeojsonLayer,
  GeoChartChoroplethLayer,
  GeoChartPointsLayer,
  GeoChartDensityLayer,
  GeoChartFlowLayer,
  GeoChartHexbinLayer,
  GeoChartClusterLayer,
  GeoChartLayer
} from "./GeoChart.svelte";
export type { DropdownOption } from "./Dropdown.svelte";
export type { HeaderAccount } from "./Header.svelte";
export { deriveInitials } from "./derive-initials.js";
export type { FileUploadItem, FileUploadStatus } from "./FileUploader.svelte";
export type {
  MenuItem,
  MenuActionItem,
  MenuDividerItem,
  MenuGroupItem,
  MenuSubmenuSide,
  MenuSelectDetail
} from "./Menu.svelte";
export type { MultiSelectOption } from "./MultiSelect.svelte";
export type {
  OverflowMenuItem,
  OverflowMenuActionItem,
  OverflowMenuDividerItem,
  OverflowMenuGroupItem,
  OverflowMenuSubmenuSide
} from "./OverflowMenu.svelte";
export {
  computeSubMenuPosition,
  pointInSafeTriangle,
  toContainingBlockPosition
} from "./menu-cascade.js";
export type {
  ProgressIndicatorItem,
  ProgressIndicatorStatus
} from "./ProgressIndicator.svelte";
export type { SideNavItem } from "./SideNav.svelte";
export type { SelectableRowProps } from "./SelectableRow.svelte";
export type { SelectableListProps } from "./SelectableList.svelte";
export type { StructuredListItem } from "./StructuredList.svelte";
export type { DisplayFontScale, DisplayContrast, DisplayLineSpacing, DisplaySettingsState } from "./DisplaySettings.svelte";
export type { TranscriptionSegment } from "./Transcription.svelte";
export type { TableColumn, TableRow } from "./Table.svelte";
export type { TableOfContentsItem } from "./TableOfContents.svelte";
export type { TabItem } from "./Tabs.svelte";
export type { HighlightTone } from "./Highlight.svelte";
export type { LanguageOption } from "./LanguageSelector.svelte";
export type { OrderedListInput, OrderedListItem } from "./OrderedList.svelte";
export type { TileVariant } from "./Tile.svelte";
export type { TileGroupItem } from "./TileGroup.svelte";
export type { TreeNode } from "./TreeView.svelte";
export type { OntologyExplorerLabels } from "./OntologyExplorerShell.svelte";
export type { ExplorerTreeLabels } from "./ExplorerTree.svelte";
export type { InspectorLabels } from "./EntityInspector.svelte";
export type { EntityCardLabels } from "./EntityCard.svelte";
export type { HoverCardLabels, HoverCardProps, HoverCardPlacement } from "./HoverCard.svelte";
export type { UnorderedListInput, UnorderedListItem } from "./UnorderedList.svelte";
export type { FlexProps, FlexDirection, FlexAlign, FlexJustify } from "./Flex.svelte";
export type { StackProps } from "./Stack.svelte";
export type { InlineProps } from "./Inline.svelte";
export type { ContainerProps, ContainerSize } from "./Container.svelte";
export type { RowProps } from "./Row.svelte";
export type { ColProps, ColSpan } from "./Col.svelte";
export type { GridProps } from "./Grid.svelte";
export type { HiddenProps, HiddenBreakpoint } from "./Hidden.svelte";
export type { DividerProps, DividerOrientation, DividerVariant } from "./Divider.svelte";
export type { AvatarSize, AvatarShape, AvatarTone } from "./Avatar.svelte";
export type { ButtonGroupOrientation, ButtonGroupSize } from "./ButtonGroup.svelte";
export type { CheckboxGroupOption, CheckboxGroupVariant } from "./CheckboxGroup.svelte";
export type { RadioGroupOption, RadioGroupVariant } from "./RadioGroup.svelte";
export type {
  TypographyVariant,
  TypographyWeight,
  TypographyTone,
  TypographyAlign
} from "./Typography.svelte";
export type { StepperStep, StepperOrientation } from "./Stepper.svelte";
export type { PortalProps } from "./Portal.svelte";
export type { PopperProps, PopperPlacement, PopperStrategy } from "./Popper.svelte";
export type { FilterPillProps, FilterPillTone } from "./FilterPill.svelte";
export type { FilterBarProps } from "./FilterBar.svelte";
export type { SelectionChipProps, SelectionChipTone } from "./SelectionChip.svelte";
export type { RangeSliderProps, RangeSliderSize } from "./RangeSlider.svelte";
export { default as ListReportPage } from "./ListReportPage.svelte";
export type { ListReportPageProps, ListReportPageNavItem, ListReportPageColumn, ListReportPageRow, ListReportPageFilter, ListReportPageAction } from "./ListReportPage.svelte";
export { default as ObjectPage } from "./ObjectPage.svelte";
export type { ObjectPageProps, ObjectPageBreadcrumbItem, ObjectPageKpi, ObjectPageField, ObjectPageColumn, ObjectPageRow } from "./ObjectPage.svelte";
export { default as KanbanBoard } from "./KanbanBoard.svelte";
export type { KanbanBoardProps, KanbanBoardColumn, KanbanBoardCard } from "./KanbanBoard.svelte";
export { default as MasterDetail } from "./MasterDetail.svelte";
export type { MasterDetailProps, MasterDetailNavItem, MasterDetailItem, MasterDetailField } from "./MasterDetail.svelte";
export { default as Dashboard } from "./Dashboard.svelte";
export type { DashboardProps, DashboardNavItem, DashboardKpi } from "./Dashboard.svelte";
export { default as Wizard } from "./Wizard.svelte";
export type { WizardProps, WizardStep } from "./Wizard.svelte";

export { default as CommentAuthorship } from "./CommentAuthorship.svelte";
export type { CommentAuthorshipProps } from "./CommentAuthorship.svelte";
export { default as CommentPin } from "./CommentPin.svelte";
export type { CommentPinProps, CommentPinVariant } from "./CommentPin.svelte";
export { default as CommentComposer } from "./CommentComposer.svelte";
export type { CommentComposerProps } from "./CommentComposer.svelte";
export { default as CommentThread } from "./CommentThread.svelte";
export type { CommentThreadProps } from "./CommentThread.svelte";
export { default as CommentLayer } from "./CommentLayer.svelte";
export type {
  CommentLayerComposerContext,
  CommentLayerCreatePayload,
  CommentLayerProps,
  ReviewMode,
} from "./CommentLayer.svelte";
export { createReviewFrameSource } from "./comment-frame-source.js";
export type {
  CommentLayerFrameSource,
  FrameSourceAdmission,
  FrameSourceDrop,
  FrameSourceDropReason,
  FrameSourceGeometry,
  FrameSourceGeometryListener,
  FrameSourcePick,
  FrameSourceRect,
  FrameSourceVisibility,
  FrameSourceWatchEntry,
} from "./comment-frame-source.js";
export { default as ReviewModeToggle } from "./ReviewModeToggle.svelte";
export type { ReviewModeToggleProps } from "./ReviewModeToggle.svelte";
export { default as OrphanList } from "./OrphanList.svelte";
export type { OrphanListProps } from "./OrphanList.svelte";
export { default as ThreadPanel } from "./ThreadPanel.svelte";
export type { ThreadPanelProps } from "./ThreadPanel.svelte";
// Comment screens of a published page (review-screens/)
export { default as ReviewCapture } from "./review-screens/ReviewCapture.svelte";
export type { ReviewCaptureProps } from "./review-screens/ReviewCapture.svelte";
export { default as ReviewPanel } from "./review-screens/Panel.svelte";
export { approveCommentContext, hiddenCharactersMessage } from "./review-screens/comment-labels.js";
export type { ApproveComment } from "./review-screens/comment-labels.js";
export { createDraftStore } from "./review-screens/drafts.js";
export type { DraftStore, OrphanDraft, ParkedDraft } from "./review-screens/drafts.js";
export type {
  CommentApproval,
  CommentOrigin,
  ReaderFollowState,
  ReaderPost,
  ReaderRow,
  ReviewScreenLocale,
} from "./review-screens/types.js";
export {
  defaultFormatAnchorLabel,
  defaultReviewLabels,
  fillLabel,
  pickLabel,
  resolveReviewLabels,
  REVIEW_LABELS_FR,
} from "./review-labels.js";
export type { ReviewAnchorLabelFormatter, ReviewLabels } from "./review-labels.js";
export {
  actorColorTone,
  formatAnchorEncodeError,
  formatAnchorLabel,
  formatPinAriaLabel,
  formatReviewError,
  isResolutionReply,
  isSafeMarkdownHref,
  parseCommentBody,
  parseCommentRefs,
  sanitizeActorColor,
} from "./review-markdown.js";
export type {
  CommentRef,
  MarkdownBlock,
  MarkdownInline,
  ParsedCommentBody,
  ResolutionRecord,
} from "./review-markdown.js";

export { createLayoutCache } from "@sentropic/diagram-canvas";
export type { LayoutCacheConfig, LayoutCacheStats } from "@sentropic/diagram-canvas";
export type { DiagramSceneSize, SceneLayoutCache } from "@sentropic/diagram-canvas/diagramSceneModel";
export { shippedSceneBindings, shippedSceneRegistry } from "@sentropic/diagram-canvas/diagramSceneModel";
export { DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, lowerLayoutHintsV2, occurrenceRef } from "@sentropic/diagram-canvas/focus-bridge";

// Survey kit (S-3)
export { default as SurveyForm } from "./SurveyForm.svelte";
export type { SurveyFormProps, SurveyFormPasskeyOffer } from "./SurveyForm.svelte";
export {
  DEFAULT_AI_EFFECT_NEUTRAL_ID,
  DEFAULT_AI_EFFECT_NON_SUBSTANTIVE,
  DEFAULT_AI_EFFECT_OPTIONS,
  fromKeynoteQuestionnaire,
  isScopedAnswerValue,
  isSurveyDefinitionV2,
  resolveAiEffectOptions,
  resolveLocalizedText,
  shuffleSurveyOptions,
} from "./survey-types.js";
export type {
  SurveyLocale,
  SurveySchemaVersion,
  LocalizedText,
  SurveyScope,
  SurveyEntryScope,
  SurveyDepthMode,
  SurveyQuestionTier,
  SurveyScaleKind,
  SurveyTextPlacement,
  SurveyTextDisplay,
  SurveyOption,
  EnrollmentField,
  SurveyEntryScopeOption,
  SurveyEntryDepthOption,
  SurveyEntryConfig,
  SurveyDeepTheme,
  QuestionBase,
  SingleChoiceQuestion,
  MultiChoiceQuestion,
  ScaleQuestion,
  AiEffectQuestion,
  RatingQuestion,
  NpsQuestion,
  SliderQuestion,
  TextQuestion,
  YesNoQuestion,
  RankingQuestion,
  MatrixQuestion,
  SurveyQuestion,
  SurveyEnrollmentMode,
  SurveyRules,
  SurveyPrivacyNoticeConfig,
  SurveyDefinition,
  PrimitiveAnswerValue,
  ScopedAnswerValue,
  AnswerValue,
  AnswerMap,
  SurveyStep,
  SurveySubmissionMode,
  SurveySubmitPayload,
  SurveyRequestLinkPayload,
  SurveyDraft,
  SurveyPendingSubmission,
  KeynoteOption,
  KeynoteEntryScopeOption,
  KeynoteEntryDepthOption,
  KeynoteEntryConfig,
  KeynoteTheme,
  KeynoteQuestion,
  KeynoteFormat,
  KeynoteQuestionnaireDoc,
  KeynoteAdapterOptions,
} from "./survey-types.js";
export {
  DEFAULT_DRAFT_TTL_MS,
  hashSurveyEmail,
  loadSurveyDraft,
  saveSurveyDraft,
  clearSurveyDraft,
  loadPendingSubmission,
  savePendingSubmission,
  clearPendingSubmission,
  hasSurveyPasskey,
  saveSurveyPasskey,
  clearAllSurveyStorage,
} from "./survey-storage.js";
export {
  isValidSurveyEmail,
  resolveExclusiveMultiChange,
  getActiveSurveyQuestions,
  getCoreSurveyQuestions,
  getDeepQuestionsForThemes,
  getClosingSurveyQuestions,
  validateSubmission,
  formatSurveyCountdown,
  buildSubmitPayload,
} from "./survey-flow.js";
export type { ActiveQuestionsOptions, QuestionValidationError } from "./survey-flow.js";
