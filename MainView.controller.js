sap.ui.define([
    "sap/dm/dme/podfoundation/controller/PluginViewController",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageBox",
    "sap/ui/core/IconPool",
    "sap/m/SelectDialog",
    "sap/m/StandardListItem",
    "sap/ui/model/Filter",
    "sap/ui/model/FilterOperator",
    "sb/custom/plugins/productionmonitoring/service/MonitoringService",
    "sb/custom/plugins/productionmonitoring/util/Formatter"
], function (PluginViewController, JSONModel, MessageBox, IconPool, SelectDialog, StandardListItem, Filter, FilterOperator, MonitoringService, Formatter) {
    "use strict";

    return PluginViewController.extend("sb.custom.plugins.productionmonitoring.controller.MainView", {

        formatter: Formatter,

        // ─── Lifecycle ────────────────────────────────────────────────────────

        onInit: function () {
            PluginViewController.prototype.onInit.apply(this, arguments);
            this.getView().addStyleClass("pmPluginRoot");
            this._initModel();
            this._oService = new MonitoringService(this);
        },

        onAfterRendering: function () {
            PluginViewController.prototype.onAfterRendering.apply(this, arguments);
            if (!this._bInitialLoad) {
                this._bInitialLoad = true;
                this._loadMaterials();
                this._loadData();
            }
        },

        onExit: function () {
            PluginViewController.prototype.onExit.apply(this, arguments);
        },

        // ─── Model Init ───────────────────────────────────────────────────────

        _initModel: function () {
            const today       = new Date();
            const sevenAgo    = new Date(today);
            sevenAgo.setDate(today.getDate() - 7);

            const oModel = new JSONModel({
                operations:       [],
                filteredOrders:   [],
                selectedOrder:    null,
                selectedOrderOps: [],
                selectedKey:      "",
                hasDetail:        false,
                isLoading:        false,
                fromDate:         this._toDateStr(sevenAgo),
                toDate:           this._toDateStr(today),
                filterWC:         "",
                filterResource:   "",
                filterMaterial:   "",
                materials:        [],
                activeStatus:     "All",
                activeWC:         "",
                col2Title:        "All Orders",
                kpis: { total: 0, active: 0, inQueue: 0, done: 0, delayed: 0 },
                workCenters:      []
            });
            this.getView().setModel(oModel, "monitor");
        },

        _toDateStr: function (d) {
            return d.toISOString().substring(0, 10);
        },

        // ─── Material list ────────────────────────────────────────────────────

        _loadMaterials: function () {
            var oModel = this.getView().getModel("monitor");
            var sPlant = this._getPlant();
            this._oService.getMaterials(sPlant)
                .then(function (aItems) {
                    var aMaterials = aItems
                        .map(function (m) {
                            return {
                                material:    m.material    || m.materialName || m.id   || "",
                                description: m.description || m.longDescription || m.name || ""
                            };
                        })
                        .filter(function (m) { return m.material; });
                    oModel.setProperty("/materials", aMaterials);
                });
        },

        // ─── Data Loading ─────────────────────────────────────────────────────

        _loadData: function () {
            const oModel = this.getView().getModel("monitor");
            oModel.setProperty("/isLoading",        true);
            oModel.setProperty("/selectedOrder",    null);
            oModel.setProperty("/selectedOrderOps", []);
            oModel.setProperty("/hasDetail",        false);
            oModel.setProperty("/selectedKey",      "");

            const sPlant = this._getPlant();
            const sFrom  = oModel.getProperty("/fromDate");
            const sTo    = oModel.getProperty("/toDate");
            const sWC    = oModel.getProperty("/filterWC");
            const sRes   = oModel.getProperty("/filterResource");

            const oParams = {
                plant:    sPlant,
                fromDate: sFrom + "T00:00:00.000Z",
                toDate:   sTo   + "T23:59:59.000Z"
            };
            if (sWC)  oParams.workCenter = sWC;
            if (sRes) oParams.resource   = sRes;

            this._oService.getSchedulesSFCTracking(oParams)
                .then(aData => {
                    oModel.setProperty("/operations", aData);
                    oModel.setProperty("/isLoading", false);
                    this._applyFilters();
                    this._autoSelectFirstOrder();
                })
                .catch(oErr => {
                    oModel.setProperty("/isLoading", false);
                    MessageBox.error(
                        this._i18n("errorLoadingData") + "\n" + (oErr.message || ""),
                        { title: this._i18n("errorTitle") }
                    );
                });
        },

        _getPlant: function () {
            try {
                const oConfig = this.getConfiguration();
                if (oConfig && oConfig.plant) { return oConfig.plant; }
                return this.getPodController().getUserPlant();
            } catch (e) {
                return "";
            }
        },

        _i18n: function (sKey) {
            return this.getView().getModel("i18n").getResourceBundle().getText(sKey);
        },

        // ─── Filter / Aggregate ───────────────────────────────────────────────

        _applyFilters: function () {
            const oModel  = this.getView().getModel("monitor");
            const aAll    = oModel.getProperty("/operations");
            const sStatus = oModel.getProperty("/activeStatus");
            const sWC     = oModel.getProperty("/activeWC");
            const sSearch = (oModel.getProperty("/searchQuery") || "").toLowerCase();
            const sMat    = (oModel.getProperty("/filterMaterial") || "").trim().toLowerCase();

            // Filter at operation level first
            let aFiltered = aAll.slice();
            if (sStatus && sStatus !== "All") {
                aFiltered = aFiltered.filter(function (o) { return o.status === sStatus; });
            }
            if (sWC) {
                aFiltered = aFiltered.filter(function (o) { return o.scheduledWorkCenter === sWC; });
            }
            if (sMat) {
                aFiltered = aFiltered.filter(function (o) {
                    return (o.material || "").toLowerCase().includes(sMat);
                });
            }
            if (sSearch) {
                aFiltered = aFiltered.filter(function (o) {
                    return (o.order       || "").toLowerCase().includes(sSearch) ||
                           (o.description || "").toLowerCase().includes(sSearch) ||
                           (o.material    || "").toLowerCase().includes(sSearch);
                });
            }

            // Group matching operations into order-level cards
            oModel.setProperty("/filteredOrders", this._groupByOrder(aFiltered));
            this._computeKPIs(aAll);
            this._computeWorkCenters(aAll);
            this._updateCol2Title(sStatus, sWC);
        },

        _groupByOrder: function (aOps) {
            const mOrders    = {};
            const aOrderKeys = [];

            aOps.forEach(function (op) {
                if (!mOrders[op.order]) {
                    mOrders[op.order] = {
                        order:              op.order,
                        description:        op.description,
                        material:           op.material || "",
                        operations:         [],
                        quantity:           0,
                        sfcCompleted:       0,
                        scheduledStartDate: null,
                        scheduledEndDate:   null,
                        statuses:           []
                    };
                    aOrderKeys.push(op.order);
                }
                var e = mOrders[op.order];
                e.operations.push(op);
                e.quantity     += (op.quantity     || 0);
                e.sfcCompleted += (op.sfcCompleted || 0);
                e.statuses.push(op.status);
                if (op.scheduledStartDate &&
                    (!e.scheduledStartDate || op.scheduledStartDate < e.scheduledStartDate)) {
                    e.scheduledStartDate = op.scheduledStartDate;
                }
                if (op.scheduledEndDate &&
                    (!e.scheduledEndDate || op.scheduledEndDate > e.scheduledEndDate)) {
                    e.scheduledEndDate = op.scheduledEndDate;
                }
            });

            return aOrderKeys.map(function (sOrder) {
                var o   = mOrders[sOrder];
                var aS  = o.statuses;
                var sAgg = aS.includes("DELAYED") ? "DELAYED"
                         : aS.includes("ACTIVE")  ? "ACTIVE"
                         : aS.every(function (s) { return s === "DONE"; }) ? "DONE"
                         : "IN_QUEUE";
                var nQ  = o.quantity;
                return {
                    order:              o.order,
                    description:        o.description,
                    material:           o.material,
                    status:             sAgg,
                    operations:         o.operations,
                    opCount:            o.operations.length,
                    opDone:             o.operations.filter(function (op) { return op.status === "DONE"; }).length,
                    quantity:           nQ,
                    sfcCompleted:       o.sfcCompleted,
                    completionPct:      nQ > 0 ? Math.round(o.sfcCompleted / nQ * 100) : 0,
                    scheduledStartDate: o.scheduledStartDate,
                    scheduledEndDate:   o.scheduledEndDate
                };
            });
        },

        _computeKPIs: function (aData) {
            const kpis = { total: aData.length, active: 0, inQueue: 0, done: 0, delayed: 0 };
            aData.forEach(o => {
                if (o.status === "ACTIVE")   { kpis.active++; }
                if (o.status === "IN_QUEUE") { kpis.inQueue++; }
                if (o.status === "DONE")     { kpis.done++; }
                if (o.status === "DELAYED")  { kpis.delayed++; }
            });
            this.getView().getModel("monitor").setProperty("/kpis", kpis);
        },

        _computeWorkCenters: function (aData) {
            const mWC = {};
            aData.forEach(o => {
                const wc = o.scheduledWorkCenter || "(none)";
                mWC[wc] = (mWC[wc] || 0) + 1;
            });
            const aWC = Object.entries(mWC)
                .map(([name, count]) => ({ name, count }))
                .sort((a, b) => b.count - a.count);
            this.getView().getModel("monitor").setProperty("/workCenters", aWC);
        },

        _updateCol2Title: function (sStatus, sWC) {
            var sTitle = "All Orders";
            if (sWC)                    { sTitle = sWC + " Orders"; }
            else if (sStatus !== "All") { sTitle = sStatus.replace("_", " ") + " Orders"; }
            this.getView().getModel("monitor").setProperty("/col2Title", sTitle);
        },

        // ─── Filter Bar Handlers ──────────────────────────────────────────────

        onGo: function () {
            this._loadData();
        },

        onRestore: function () {
            const oModel   = this.getView().getModel("monitor");
            const today    = new Date();
            const sevenAgo = new Date(today);
            sevenAgo.setDate(today.getDate() - 7);
            oModel.setProperty("/fromDate",      this._toDateStr(sevenAgo));
            oModel.setProperty("/toDate",        this._toDateStr(today));
            oModel.setProperty("/filterWC",       "");
            oModel.setProperty("/filterResource", "");
            oModel.setProperty("/filterMaterial", "");
            oModel.setProperty("/activeStatus",   "All");
            oModel.setProperty("/activeWC",      "");
            oModel.setProperty("/searchQuery",   "");
            this._loadData();
        },

        onRefresh: function () {
            this._loadData();
        },

        // ─── Material Value Help ──────────────────────────────────────────────

        onMaterialValueHelp: function () {
            var oView = this.getView();

            if (!this._oMaterialDialog) {
                this._oMaterialDialog = new SelectDialog({
                    title:              "Select Material",
                    noDataText:         "No materials found",
                    multiSelect:        false,
                    rememberSelections: false,
                    search: function (oEvent) {
                        var sVal     = oEvent.getParameter("value") || "";
                        var aFilters = [];
                        if (sVal.trim()) {
                            aFilters = [new Filter({
                                filters: [
                                    new Filter("material",    FilterOperator.Contains, sVal),
                                    new Filter("description", FilterOperator.Contains, sVal)
                                ],
                                and: false
                            })];
                        }
                        oEvent.getParameter("itemsBinding").filter(aFilters);
                    },
                    confirm: function (oEvent) {
                        var oItem = oEvent.getParameter("selectedItem");
                        if (oItem) {
                            oView.getModel("monitor")
                                 .setProperty("/filterMaterial", oItem.getTitle());
                        }
                    },
                    cancel: function () { /* nothing */ }
                });

                this._oMaterialDialog.bindAggregation("items", {
                    path:     "monitor>/materials",
                    template: new StandardListItem({
                        title:       "{monitor>material}",
                        description: "{monitor>description}"
                    })
                });

                oView.addDependent(this._oMaterialDialog);
            }

            this._oMaterialDialog.open();
        },

        // ─── Column 1 Handlers ────────────────────────────────────────────────

        onKpiPress: function (oEvent) {
            const sStatus  = oEvent.getSource().data("status");
            const oModel   = this.getView().getModel("monitor");
            const sCurrent = oModel.getProperty("/activeStatus");
            oModel.setProperty("/activeStatus", sCurrent === sStatus ? "All" : sStatus);
            oModel.setProperty("/activeWC",     "");
            this._applyFilters();
        },

        onWCPress: function (oEvent) {
            const oCtx   = oEvent.getSource().getBindingContext("monitor");
            const sWC    = oCtx.getProperty("name");
            const oModel = this.getView().getModel("monitor");
            const sCurr  = oModel.getProperty("/activeWC");
            oModel.setProperty("/activeWC",     sCurr === sWC ? "" : sWC);
            this._applyFilters();
        },

        // ─── Column 2 Handlers ────────────────────────────────────────────────

        onSearchChange: function (oEvent) {
            const sVal = oEvent.getParameter("newValue") || oEvent.getParameter("query") || "";
            this.getView().getModel("monitor").setProperty("/searchQuery", sVal);
            this._applyFilters();
        },

        onOrderPress: function (oEvent) {
            const oCtx   = oEvent.getSource().getBindingContext("monitor");
            const oOrder = oCtx.getObject();
            this._selectOrder(oOrder);
        },

        // ─── Auto-select first order after a data load ────────────────────────

        _autoSelectFirstOrder: function () {
            var aOrders = this.getView().getModel("monitor").getProperty("/filteredOrders");
            if (aOrders && aOrders.length > 0) {
                this._selectOrder(aOrders[0]);
            }
        },

        // ─── Core selection logic (shared by press + auto-select) ─────────────

        _selectOrder: function (oOrder) {
            const oCtrl = this;
            const nPct  = oOrder.quantity > 0
                ? Math.round(oOrder.sfcCompleted / oOrder.quantity * 100) : 0;

            const oSelectedOrder = {
                order:              oOrder.order,
                description:        oOrder.description,
                status:             oOrder.status,
                completionPct:      nPct,
                quantity:           oOrder.quantity,
                sfcCompleted:       oOrder.sfcCompleted,
                opCount:            oOrder.opCount,
                opDone:             oOrder.opDone,
                scheduledStartDate: oOrder.scheduledStartDate,
                scheduledEndDate:   oOrder.scheduledEndDate,
                timelineHtml:       "<div class=\"pmTimelinePlaceholder\">Loading timeline…</div>",
                bottleneckHtml:     "<div class=\"pmTimelinePlaceholder\">Loading analysis…</div>",
                activeView:         "timeline"
            };

            // Each operation gets its own sfcCards slot, loaded in parallel
            const aOps = (oOrder.operations || []).map(function (op) {
                return Object.assign({}, op, {
                    completionPct:   op.quantity > 0
                        ? Math.round(op.sfcCompleted / op.quantity * 100) : 0,
                    sfcCards:        [],
                    sfcCardsLoading: !!(op.sfcs && op.sfcs.length)
                });
            });

            const oModel = this.getView().getModel("monitor");
            oModel.setProperty("/selectedKey",      oOrder.order);
            oModel.setProperty("/selectedOrder",    oSelectedOrder);
            oModel.setProperty("/selectedOrderOps", aOps);
            oModel.setProperty("/hasDetail",        true);

            // Load SFC step cards (for potential future use) and the timeline
            aOps.forEach(function (op, i) {
                oCtrl._loadSfcCardsForIndex(op, i);
            });
            oCtrl._loadOrderTimeline(oOrder.operations || []);
        },

        // ─── Timeline: load production logs for all SFCs of an order ─────────

        _loadOrderTimeline: function (aOps) {
            const oModel = this.getView().getModel("monitor");
            const sPlant = this._getPlant();
            const oCtrl  = this;

            // Collect unique SFCs across all operations
            const mSeen = {}, aAllSfcs = [];
            aOps.forEach(function (op) {
                (op.sfcs || []).forEach(function (sSfc) {
                    if (!mSeen[sSfc]) { mSeen[sSfc] = true; aAllSfcs.push(sSfc); }
                });
            });

            if (!aAllSfcs.length) {
                oModel.setProperty("/selectedOrder/timelineHtml",
                    "<div class=\"pmTimelinePlaceholder\">No SFCs available for timeline</div>");
                oModel.setProperty("/selectedOrder/bottleneckHtml",
                    "<div class=\"pmTimelinePlaceholder\">No SFCs available for analysis</div>");
                return;
            }

            const aFetches = aAllSfcs.map(function (sSfc) {
                return oCtrl._oService.getProductionLog(sSfc, sPlant)
                    .then(function (oResult) { return { sfc: sSfc, events: oResult.log }; })
                    .catch(function ()        { return { sfc: sSfc, events: [] }; });
            });

            Promise.all(aFetches).then(function (aRows) {
                oModel.setProperty("/selectedOrder/timelineHtml",
                    oCtrl._buildTimelineSvg(aRows));
                oModel.setProperty("/selectedOrder/bottleneckHtml",
                    oCtrl._buildBottleneckSvg(aRows));
            });
        },

        // ─── Build SVG timeline chart ─────────────────────────────────────────
        //  aRows: [ { sfc: "...", events: [{ EventType, EventOccuredAtLocal, RoutingStep, WorkCenter }] } ]

        _buildTimelineSvg: function (aRows) {
            var aData = aRows.filter(function (r) { return r.events && r.events.length > 0; });
            if (!aData.length) {
                return "<div class=\"pmTimelinePlaceholder\">No timeline events found</div>";
            }

            // ── Global time range ───────────────────────────────────────────
            var tMin = Infinity, tMax = -Infinity;
            aData.forEach(function (d) {
                d.events.forEach(function (e) {
                    var t = Date.parse(e.EventOccuredAtLocal);
                    if (t < tMin) { tMin = t; }
                    if (t > tMax) { tMax = t; }
                });
            });
            var tSpan = (tMax - tMin) || 60000;
            var tPad  = tSpan * 0.05;
            tMin -= tPad;  tMax += tPad;  tSpan = tMax - tMin;

            // ── Layout ──────────────────────────────────────────────────────
            var LABEL_W = 110,  CHART_W = 550, PAD_R = 12;
            var ROW_H   = 36,   PAD_V   = 8,   AXIS_H = 34, LEG_H = 26;
            var nRows   = aData.length;
            var SVG_W   = LABEL_W + CHART_W + PAD_R;
            var SVG_H   = PAD_V + nRows * ROW_H + AXIS_H + LEG_H + PAD_V;

            function xOf(sTs) {
                return LABEL_W + ((Date.parse(sTs) - tMin) / tSpan) * CHART_W;
            }
            function esc(s) {
                return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
            }

            // ── Event palette ───────────────────────────────────────────────
            var mColor = {
                "SFC_CREATE":   "#adb5bd",
                "SFC_START":    "#107e3e",
                "SFC_COMPLETE": "#0070f2",
                "SFC_DONE":     "#e9730c",
                "GR_CREATE":    "#9e33c0"
            };

            // ── SAP icon glyphs (flag for START/COMPLETE, inventory for GR) ─
            var oFlagInfo = IconPool.getIconInfo("sap-icon://flag");
            var oInvInfo  = IconPool.getIconInfo("sap-icon://inventory");
            var sFlagChar = oFlagInfo ? oFlagInfo.content    : "";
            var sFlagFnt  = oFlagInfo ? oFlagInfo.fontFamily : "SAP-icons";
            var sInvChar  = oInvInfo  ? oInvInfo.content     : "";
            var sInvFnt   = oInvInfo  ? oInvInfo.fontFamily  : "SAP-icons";

            // Helper: render an icon glyph.
            //  bOnLine=false (default) → icon centred on cy
            //  bOnLine=true           → bottom of icon sits on cy (icon stands on the rail)
            function iconGlyph(sChar, sFnt, cx, cy, sColor, sTipText, nSize, bOnLine) {
                nSize = nSize || 14;
                // Shift centre upward by ≈ half the em size so the bottom lands on cy
                var yPos = bOnLine ? (cy - nSize * 0.52) : cy;
                return "<text x=\""+cx+"\" y=\""+yPos+"\"" +
                       " text-anchor=\"middle\" dominant-baseline=\"central\"" +
                       " font-family=\""+sFnt+"\" font-size=\""+nSize+"\" fill=\""+sColor+"\">" +
                       sChar + "<title>"+sTipText+"</title></text>";
            }

            var sSvg = "<svg xmlns=\"http://www.w3.org/2000/svg\"" +
                " width=\"100%\" viewBox=\"0 0 " + SVG_W + " " + SVG_H + "\"" +
                " preserveAspectRatio=\"xMinYMid meet\"" +
                " style=\"display:block;font-family:Arial,sans-serif\">";

            var yChartTop = PAD_V;
            var yChartBot = PAD_V + nRows * ROW_H;

            // ── Axis grid lines + labels ─────────────────────────────────────
            var nTicks   = 5;
            var bMultiDay = (tMax - tMin) > 86400000;
            for (var ti = 0; ti <= nTicks; ti++) {
                var xTick = LABEL_W + (ti / nTicks) * CHART_W;
                var oTick = new Date(tMin + (ti / nTicks) * tSpan);
                var sLbl  = bMultiDay
                    ? oTick.toLocaleDateString("en-US", { month: "short", day: "numeric" }) + " " +
                      oTick.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false })
                    : oTick.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false });

                sSvg += "<line x1=\"" + xTick + "\" y1=\"" + yChartTop + "\" x2=\"" + xTick + "\" y2=\"" + yChartBot +
                        "\" stroke=\"#e8eaec\" stroke-width=\"1\" stroke-dasharray=\"3,3\"/>";
                sSvg += "<line x1=\"" + xTick + "\" y1=\"" + yChartBot + "\" x2=\"" + xTick + "\" y2=\"" + (yChartBot + 5) +
                        "\" stroke=\"#adb5bd\" stroke-width=\"1\"/>";
                sSvg += "<text x=\"" + xTick + "\" y=\"" + (yChartBot + 18) +
                        "\" text-anchor=\"middle\" font-size=\"9\" fill=\"#6a6d70\">" + esc(sLbl) + "</text>";
            }
            // Axis baseline
            sSvg += "<line x1=\"" + LABEL_W + "\" y1=\"" + yChartBot + "\" x2=\"" + (LABEL_W + CHART_W) + "\" y2=\"" + yChartBot +
                    "\" stroke=\"#d9dbdd\" stroke-width=\"1\"/>";

            // ── Rows ─────────────────────────────────────────────────────────
            aData.forEach(function (d, i) {
                var yRow = PAD_V + i * ROW_H;
                var yMid = yRow + ROW_H / 2;

                // Alternating bg
                sSvg += "<rect x=\"" + LABEL_W + "\" y=\"" + yRow + "\" width=\"" + CHART_W + "\" height=\"" + ROW_H +
                        "\" fill=\"" + (i % 2 === 0 ? "#fafbfc" : "#fff") + "\"/>";

                // SFC label (last 14 chars to keep it short)
                var sLblText = d.sfc.length > 15 ? "…" + d.sfc.slice(-14) : d.sfc;
                sSvg += "<text x=\"" + (LABEL_W - 6) + "\" y=\"" + (yMid + 4) +
                        "\" text-anchor=\"end\" font-size=\"10\" font-weight=\"700\" fill=\"#1d2d3e\">" + esc(sLblText) + "</text>";

                // Connecting rail between first and last event
                if (d.events.length > 1) {
                    var x0 = xOf(d.events[0].EventOccuredAtLocal);
                    var x1 = xOf(d.events[d.events.length - 1].EventOccuredAtLocal);
                    sSvg += "<line x1=\"" + x0 + "\" y1=\"" + yMid + "\" x2=\"" + x1 + "\" y2=\"" + yMid +
                            "\" stroke=\"#d9dbdd\" stroke-width=\"2\"/>";
                }

                // Event markers
                d.events.forEach(function (e) {
                    var x      = xOf(e.EventOccuredAtLocal);
                    var sColor = mColor[e.EventType] || "#8696a6";
                    var sTip   = esc(e.EventType + (e.RoutingStep ? " [" + e.RoutingStep + "]" : "") +
                                     (e.WorkCenter ? " @ " + e.WorkCenter : ""));

                    switch (e.EventType) {
                        case "SFC_CREATE":
                            // Small grey circle
                            sSvg += "<circle cx=\"" + x + "\" cy=\"" + yMid + "\" r=\"3.5\" fill=\"" + sColor + "\" opacity=\"0.8\">" +
                                    "<title>" + sTip + "</title></circle>";
                            break;
                        case "SFC_START":
                            // sap-icon://flag — green, pole sits on the rail
                            sSvg += sFlagChar
                                ? iconGlyph(sFlagChar, sFlagFnt, x, yMid, sColor, sTip, 14, true)
                                : "<polygon points=\""+(x-5)+","+(yMid-5.5)+" "+(x+6)+","+yMid+" "+(x-5)+","+(yMid+5.5)+"\" fill=\""+sColor+"\"><title>"+sTip+"</title></polygon>";
                            break;
                        case "SFC_COMPLETE":
                            // sap-icon://flag — blue, pole sits on the rail
                            sSvg += sFlagChar
                                ? iconGlyph(sFlagChar, sFlagFnt, x, yMid, sColor, sTip, 14, true)
                                : "<rect x=\""+(x-4.5)+"\" y=\""+(yMid-4.5)+"\" width=\"9\" height=\"9\" fill=\""+sColor+"\"><title>"+sTip+"</title></rect>";
                            break;
                        case "SFC_DONE":
                            // Larger orange circle with ring
                            sSvg += "<circle cx=\""+x+"\" cy=\""+yMid+"\" r=\"7\" fill=\""+sColor+"\" opacity=\"0.25\"/>";
                            sSvg += "<circle cx=\""+x+"\" cy=\""+yMid+"\" r=\"5\" fill=\""+sColor+"\">" +
                                    "<title>" + sTip + "</title></circle>";
                            break;
                        case "GR_CREATE":
                            // sap-icon://inventory — purple, bottom sits on the rail
                            sSvg += sInvChar
                                ? iconGlyph(sInvChar, sInvFnt, x, yMid, sColor, sTip, 14, true)
                                : "<polygon points=\""+x+","+(yMid-6.5)+" "+(x+6)+","+yMid+" "+x+","+(yMid+6.5)+" "+(x-6)+","+yMid+"\" fill=\""+sColor+"\"><title>"+sTip+"</title></polygon>";
                            break;
                        default:
                            sSvg += "<circle cx=\""+x+"\" cy=\""+yMid+"\" r=\"4\" fill=\""+sColor+"\">" +
                                    "<title>" + sTip + "</title></circle>";
                    }
                });
            });

            // ── Legend ───────────────────────────────────────────────────────
            var yLeg  = yChartBot + AXIS_H + 2;
            var xLeg  = LABEL_W;
            var aLeg  = [
                { key: "SFC_CREATE",   label: "Created",       color: "#adb5bd" },
                { key: "SFC_START",    label: "Started",       color: "#107e3e" },
                { key: "SFC_COMPLETE", label: "Step Complete", color: "#0070f2" },
                { key: "SFC_DONE",     label: "Done",          color: "#e9730c" },
                { key: "GR_CREATE",    label: "Goods Receipt", color: "#9e33c0" }
            ];
            aLeg.forEach(function (l) {
                switch (l.key) {
                    case "SFC_START":
                        sSvg += sFlagChar
                            ? iconGlyph(sFlagChar, sFlagFnt, xLeg, yLeg, l.color, "", 13)
                            : "<polygon points=\""+(xLeg-1)+","+(yLeg-4)+" "+(xLeg+7)+","+yLeg+" "+(xLeg-1)+","+(yLeg+4)+"\" fill=\""+l.color+"\"/>";
                        break;
                    case "SFC_COMPLETE":
                        sSvg += sFlagChar
                            ? iconGlyph(sFlagChar, sFlagFnt, xLeg, yLeg, l.color, "", 13)
                            : "<rect x=\""+(xLeg-3.5)+"\" y=\""+(yLeg-3.5)+"\" width=\"7\" height=\"7\" fill=\""+l.color+"\"/>";
                        break;
                    case "GR_CREATE":
                        sSvg += sInvChar
                            ? iconGlyph(sInvChar, sInvFnt, xLeg, yLeg, l.color, "", 13)
                            : "<polygon points=\""+xLeg+","+(yLeg-5)+" "+(xLeg+5)+","+yLeg+" "+xLeg+","+(yLeg+5)+" "+(xLeg-5)+","+yLeg+"\" fill=\""+l.color+"\"/>";
                        break;
                    default:
                        sSvg += "<circle cx=\""+xLeg+"\" cy=\""+yLeg+"\" r=\""+(l.key==="SFC_DONE"?5:3.5)+"\" fill=\""+l.color+"\"/>";
                }
                sSvg += "<text x=\""+(xLeg+10)+"\" y=\""+(yLeg+4)+"\" font-size=\"10\" fill=\"#6a6d70\">"+esc(l.label)+"</text>";
                xLeg += 108;
            });

            sSvg += "</svg>";
            return "<div class=\"pmTimelineScroll\">" + sSvg + "</div>";
        },

        // ─── Build Resource Bottleneck bar chart ──────────────────────────────────
        //  aRows: [ { sfc, events: [{ EventType, EventOccuredAtLocal, WorkCenter, Resource }] } ]
        //  Cycle time = SFC_START → SFC_COMPLETE per (SFC, Resource)
        //  Sorted descending by avg; top = red, 2nd = orange, rest = green

        _buildBottleneckSvg: function (aRows) {
            var mRes = {};   // resource → [cycleMs, ...]

            aRows.forEach(function (d) {
                var aEvt = (d.events || []).slice().sort(function (a, b) {
                    return Date.parse(a.EventOccuredAtLocal) - Date.parse(b.EventOccuredAtLocal);
                });
                var mLastStart = {};
                aEvt.forEach(function (e) {
                    var sRes = (e.Resource && e.Resource.trim())
                             || (e.WorkCenter && e.WorkCenter.trim())
                             || "(unknown)";
                    var t    = Date.parse(e.EventOccuredAtLocal);
                    if (e.EventType === "SFC_START") {
                        mLastStart[sRes] = t;
                    } else if (e.EventType === "SFC_COMPLETE" && mLastStart[sRes]) {
                        var nCycle = t - mLastStart[sRes];
                        if (nCycle > 0) {
                            if (!mRes[sRes]) { mRes[sRes] = []; }
                            mRes[sRes].push(nCycle);
                        }
                        delete mLastStart[sRes];
                    }
                });
            });

            var aStats = Object.keys(mRes).map(function (sRes) {
                var aTimes = mRes[sRes];
                var nSum   = aTimes.reduce(function (a, b) { return a + b; }, 0);
                var nAvg   = Math.round(nSum / aTimes.length / 60000);
                var nMax   = Math.round(Math.max.apply(null, aTimes) / 60000);
                return { resource: sRes, count: aTimes.length, avg: nAvg, max: nMax };
            });

            if (!aStats.length) {
                return "<div class=\"pmTimelinePlaceholder\">No cycle time data found." +
                       "<br/>Requires paired SFC_START + SFC_COMPLETE events per resource.</div>";
            }

            aStats.sort(function (a, b) { return b.avg - a.avg; });

            var nScaleMax = Math.max.apply(null, aStats.map(function (s) { return s.max; })) || 1;

            // ── Layout ──────────────────────────────────────────────────────
            var LABEL_W = 140, BAR_W = 360, PAD_R = 24;
            var ROW_H   = 32,  PAD_V = 10,  AXIS_H = 30;
            var nRows   = aStats.length;
            var SVG_W   = LABEL_W + BAR_W + PAD_R;
            var SVG_H   = PAD_V + nRows * ROW_H + AXIS_H + PAD_V;

            function esc(s) {
                return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;")
                                      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
            }

            var sSvg = "<svg xmlns=\"http://www.w3.org/2000/svg\"" +
                " width=\"100%\" viewBox=\"0 0 " + SVG_W + " " + SVG_H + "\"" +
                " preserveAspectRatio=\"xMinYMid meet\"" +
                " style=\"display:block;font-family:Arial,sans-serif\">";

            var yBase = PAD_V + nRows * ROW_H;

            // Grid lines + axis labels
            var nTicks = 5;
            for (var ti = 0; ti <= nTicks; ti++) {
                var xTick    = LABEL_W + (ti / nTicks) * BAR_W;
                var nTickVal = Math.round(nScaleMax * ti / nTicks);
                sSvg += "<line x1=\"" + xTick.toFixed(1) + "\" y1=\"" + PAD_V +
                        "\" x2=\"" + xTick.toFixed(1) + "\" y2=\"" + yBase +
                        "\" stroke=\"#e8eaec\" stroke-width=\"1\" stroke-dasharray=\"3,3\"/>";
                sSvg += "<text x=\"" + xTick.toFixed(1) + "\" y=\"" + (yBase + 16) +
                        "\" text-anchor=\"middle\" font-size=\"9\" fill=\"#6a6d70\">" +
                        esc(nTickVal + "m") + "</text>";
            }
            sSvg += "<line x1=\"" + LABEL_W + "\" y1=\"" + yBase +
                    "\" x2=\"" + (LABEL_W + BAR_W) + "\" y2=\"" + yBase +
                    "\" stroke=\"#d9dbdd\" stroke-width=\"1\"/>";

            // Rows
            aStats.forEach(function (s, i) {
                var yRow    = PAD_V + i * ROW_H;
                var yMid    = yRow + ROW_H / 2;
                var sBarCol = i === 0 ? "#bb0000" : i === 1 ? "#e9730c" : "#107e3e";
                var barH    = ROW_H * 0.45;
                var nAvgW   = (s.avg / nScaleMax) * BAR_W;
                var xMax    = LABEL_W + (s.max / nScaleMax) * BAR_W;

                // Alternating bg
                sSvg += "<rect x=\"" + LABEL_W + "\" y=\"" + yRow + "\" width=\"" + BAR_W +
                        "\" height=\"" + ROW_H + "\" fill=\"" + (i % 2 === 0 ? "#fafbfc" : "#fff") + "\"/>";

                // Resource label
                var sLbl = s.resource.length > 20 ? s.resource.slice(0, 19) + "…" : s.resource;
                sSvg += "<text x=\"" + (LABEL_W - 6) + "\" y=\"" + yMid +
                        "\" text-anchor=\"end\" font-size=\"11\" font-weight=\"700\" fill=\"#1d2d3e\"" +
                        " dominant-baseline=\"central\">" + esc(sLbl) + "</text>";

                // Avg bar
                sSvg += "<rect x=\"" + LABEL_W + "\" y=\"" + (yMid - barH / 2).toFixed(1) +
                        "\" width=\"" + Math.max(nAvgW, 2).toFixed(1) + "\" height=\"" + barH.toFixed(1) +
                        "\" fill=\"" + sBarCol + "\" rx=\"2\" opacity=\"0.85\"/>";

                // Max marker — thin vertical line at max position
                if (s.max > s.avg) {
                    sSvg += "<line x1=\"" + xMax.toFixed(1) + "\" y1=\"" + (yMid - barH / 2 - 2).toFixed(1) +
                            "\" x2=\"" + xMax.toFixed(1) + "\" y2=\"" + (yMid + barH / 2 + 2).toFixed(1) +
                            "\" stroke=\"" + sBarCol + "\" stroke-width=\"2\" opacity=\"0.55\"/>";
                }

                // Value label
                var xValLbl  = LABEL_W + nAvgW + 6;
                var sValText = "avg " + s.avg + "m / max " + s.max + "m  ×" + s.count;
                sSvg += "<text x=\"" + xValLbl.toFixed(1) + "\" y=\"" + yMid +
                        "\" font-size=\"10\" fill=\"#1d2d3e\" dominant-baseline=\"central\">" +
                        esc(sValText) + "</text>";
            });

            // Legend
            var yLeg    = yBase + AXIS_H - 6;
            var aLeg    = [
                { color: "#bb0000", label: "Bottleneck" },
                { color: "#e9730c", label: "2nd worst"  },
                { color: "#107e3e", label: "Normal"      }
            ];
            var xLeg = LABEL_W;
            aLeg.forEach(function (l) {
                sSvg += "<rect x=\"" + xLeg + "\" y=\"" + (yLeg - 5) + "\" width=\"12\" height=\"10\"" +
                        " fill=\"" + l.color + "\" rx=\"2\"/>";
                sSvg += "<text x=\"" + (xLeg + 16) + "\" y=\"" + (yLeg + 1) +
                        "\" font-size=\"10\" fill=\"#6a6d70\">" + esc(l.label) + "</text>";
                xLeg += 90;
            });

            sSvg += "</svg>";
            return "<div class=\"pmTimelineScroll\">" + sSvg + "</div>";
        },

        _loadSfcCardsForIndex: function (oOp, nIndex) {
            const aSfcs   = Array.isArray(oOp.sfcs) ? oOp.sfcs : [];
            const sStepId = oOp.operation;
            const sPlant  = this._getPlant();
            const oModel  = this.getView().getModel("monitor");
            const oCtrl   = this;
            const sPath   = "/selectedOrderOps/" + nIndex;

            if (!aSfcs.length) {
                oModel.setProperty(sPath + "/sfcCardsLoading", false);
                return;
            }

            const sBase    = this.getPublicApiRestDataSourceUri();
            const aFetches = aSfcs.map(function (sSfc) {
                return new Promise(function (resolve) {
                    oCtrl.ajaxGetRequest(
                        sBase + "sfc/v1/sfcdetail",
                        { plant: sPlant, sfc: sSfc },
                        function (oData) { resolve({ sfc: sSfc, data: oData }); },
                        function ()      { resolve({ sfc: sSfc, data: null }); }
                    );
                });
            });

            Promise.all(aFetches).then(function (aResults) {
                const mState = { "ACTIVE": "Warning", "DONE": "Success", "HOLD": "Error", "NEW": "None", "IN_QUEUE": "None" };
                const mClass = {
                    "ACTIVE":   "pmSfcCard pmSfcCard--active",
                    "DONE":     "pmSfcCard pmSfcCard--done",
                    "HOLD":     "pmSfcCard pmSfcCard--hold",
                    "NEW":      "pmSfcCard pmSfcCard--queued",
                    "IN_QUEUE": "pmSfcCard pmSfcCard--queued"
                };

                const aCards = aResults.map(function (r) {
                    const aSteps   = (r.data && Array.isArray(r.data.steps)) ? r.data.steps : [];
                    const step     = aSteps.find(function (s) { return s.stepId === sStepId; });
                    const nDone    = aSteps.filter(function (s) { return s.stepDone; }).length;
                    const nTotal   = aSteps.length;
                    const aInWork  = aSteps.filter(function (s) { return (s.quantityInWork  || 0) > 0; });
                    const aInQueue = aSteps.filter(function (s) { return (s.quantityInQueue || 0) > 0; });
                    const sPhase   = aInWork.length > 0
                        ? aInWork.map(function (s) { return s.description || s.stepId; }).join(" · ")
                        : aInQueue.length > 0
                            ? (aInQueue[0].description || aInQueue[0].stepId) + " (queued)"
                            : nDone === nTotal && nTotal > 0 ? "All steps complete" : "—";
                    const sStat = (r.data && r.data.status && r.data.status.description) || "—";

                    return {
                        sfc:            r.sfc,
                        sfcStatus:      sStat,
                        sfcStatusState: mState[sStat] || "None",
                        cardClass:      mClass[sStat] || "pmSfcCard",
                        stepsDone:      nDone,
                        stepsTotal:     nTotal,
                        stepsPct:       nTotal ? Math.round(nDone / nTotal * 100) : 0,
                        currentPhase:   sPhase,
                        opInQueue:      step ? (step.quantityInQueue || 0) : "—",
                        opInWork:       step ? (step.quantityInWork  || 0) : "—",
                        opDone:         step ? (step.quantityDone    || 0) : "—",
                        schStart:       oOp.scheduledStartDate || null,
                        schEnd:         oOp.scheduledEndDate   || null,
                        actStart:       oOp.actualStartDate    || null,
                        actEnd:         (sStat === "DONE") ? (oOp.actualEndDate || null) : null
                    };
                });

                oModel.setProperty(sPath + "/sfcCards",        aCards);
                oModel.setProperty(sPath + "/sfcCardsLoading", false);
            });
        },

        _computeVariance: function (oOp) {
            if (!oOp.actualStartDate || !oOp.scheduledStartDate) { return null; }
            return Math.round(
                (new Date(oOp.actualStartDate) - new Date(oOp.scheduledStartDate)) / 60000
            );
        },

        // ─── Column 3 Action Handlers ─────────────────────────────────────────

        onActionPress: function () {
            // placeholder — order-level action
        },

        _openSfcDialog: function (oOp) {
            if (!oOp) { return; }
            const aSfcs   = oOp.sfcs || [];
            const sStepId = oOp.operation;
            const sPlant  = this._getPlant();
            const oView   = this.getView();
            const oCtrl   = this;

            if (!this._oSfcDialog) {
                this._oSfcDialog = sap.ui.xmlfragment(
                    oView.getId(),
                    "sb.custom.plugins.productionmonitoring.view.SfcDialog",
                    this
                );
                oView.addDependent(this._oSfcDialog);
            }

            const oDialogModel = new JSONModel({
                title: "SFCs — Order " + oOp.order + " / Op " + oOp.operation
                    + (oOp.description ? "  (" + oOp.description + ")" : ""),
                sfcs: []
            });
            this._oSfcDialog.setModel(oDialogModel, "sfcDlg");
            this._oSfcDialog.open();

            if (aSfcs.length === 0) {
                oDialogModel.setProperty("/sfcs", [{ sfc: "—", status: "No SFCs released", inQueue: "—", inWork: "—", done: "—", stepDone: false }]);
                return;
            }

            const sBase    = this.getPublicApiRestDataSourceUri();
            const aFetches = aSfcs.map(sSfc =>
                new Promise(resolve => {
                    oCtrl.ajaxGetRequest(
                        sBase + "sfc/v1/sfcdetail",
                        { plant: sPlant, sfc: sSfc },
                        oData  => resolve({ sfc: sSfc, data: oData }),
                        ()     => resolve({ sfc: sSfc, data: null })
                    );
                })
            );

            Promise.all(aFetches).then(aResults => {
                const aItems = aResults.map(r => {
                    const aSteps   = (r.data && Array.isArray(r.data.steps)) ? r.data.steps : [];
                    const step     = aSteps.find(s => s.stepId === sStepId);
                    const nDone    = aSteps.filter(s => s.stepDone).length;
                    const nTotal   = aSteps.length;

                    // Current phases: all steps with inWork > 0
                    const aInWork  = aSteps.filter(s => s.quantityInWork > 0);
                    const aInQueue = aSteps.filter(s => s.quantityInQueue > 0);
                    const sPhase   = aInWork.length > 0
                        ? aInWork.map(s => s.description).join(" · ")
                        : aInQueue.length > 0
                            ? aInQueue[0].description + " (queued)"
                            : "—";

                    const sSfcStatus = (r.data && r.data.status && r.data.status.description) || "—";
                    const mStateMap  = { "ACTIVE": "Warning", "DONE": "Success", "HOLD": "Error" };

                    return {
                        sfc:            r.sfc,
                        sfcStatus:      sSfcStatus,
                        sfcStatusState: mStateMap[sSfcStatus] || "None",
                        stepsDoneText:  nTotal ? nDone + " / " + nTotal : "—",
                        stepsDoneState: nDone === nTotal && nTotal > 0 ? "Success" : nDone > 0 ? "Warning" : "None",
                        currentPhase:   sPhase,
                        totalScrapped:  aSteps.reduce((s, x) => s + (x.quantityScrapped || 0), 0),
                        totalRejected:  aSteps.reduce((s, x) => s + (x.quantityRejected || 0), 0),
                        inQueue:        step ? (step.quantityInQueue || 0) : "—",
                        inWork:         step ? (step.quantityInWork  || 0) : "—",
                        done:           step ? (step.quantityDone    || 0) : "—",
                        stepDone:       step ? !!step.stepDone : false
                    };
                });
                oDialogModel.setProperty("/sfcs", aItems);
            });
        },

        onSfcDialogClose: function () {
            if (this._oSfcDialog) { this._oSfcDialog.close(); }
        },

        // ─── Production Log Dialog ────────────────────────────────────────────

        onViewSfcLog: function (oEvent) {
            const sSfc = oEvent.getSource().getBindingContext("sfcDlg").getProperty("sfc");
            this._openProductionLogDialog(sSfc);
        },

        _openProductionLogDialog: function (sSfc) {
            const oView = this.getView();
            if (!this._oLogDialog) {
                this._oLogDialog = sap.ui.xmlfragment(
                    oView.getId(),
                    "sb.custom.plugins.productionmonitoring.view.ProductionLogDialog",
                    this
                );
                oView.addDependent(this._oLogDialog);
            }
            const oLogModel = new JSONModel({
                title:      "Production Log — " + sSfc,
                noDataText: "Loading…",
                sfcInfo:    {},
                log:        []
            });
            this._oLogDialog.setModel(oLogModel, "prodLog");
            this._oLogDialog.open();

            const oCtrl = this;
            this._oService.getProductionLog(sSfc, this._getPlant())
                .then(function (oResult) {
                    oLogModel.setProperty("/sfcInfo", oResult.sfcInfo);
                    oLogModel.setProperty("/log",     oResult.log);
                    if (!oResult.log.length) {
                        oLogModel.setProperty("/noDataText", "No production log events found");
                    }
                })
                .catch(function () {
                    oLogModel.setProperty("/noDataText", "Failed to load production log");
                });
        },

        onSfcLogClose: function () {
            if (this._oLogDialog) { this._oLogDialog.close(); }
        },

        onSfcCardLogPress: function (oEvent) {
            const sSfc = oEvent.getSource().getBindingContext("monitor").getProperty("sfc");
            this._openProductionLogDialog(sSfc);
        },

        onReschedulePress: function () {
            MessageBox.information(this._i18n("msgRescheduleNotImplemented"));
        },

        onFlagIssuePress: function () {
            MessageBox.information(this._i18n("msgFlagNotImplemented"));
        }
    });
});
