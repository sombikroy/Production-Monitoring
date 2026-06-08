sap.ui.define([], function () {
    "use strict";

    const MOCK_DATA = [
        { order: "2102834", operation: "0010", description: "EM6 Assembly",   scheduledWorkCenter: "ASY-01", actualWorkCenter: "ASY-01", scheduledResource: "", actualResource: "", activityId: "ACT-001", quantity: 50,  sfcCompleted: 50,  sfcInWork: 0,  status: "DONE",     scheduledStartDate: "2026-05-05T07:00:00Z", actualStartDate: "2026-05-05T07:12:00Z", scheduledEndDate: "2026-05-05T11:00:00Z", actualEndDate: "2026-05-05T11:08:00Z", scheduledDuration: 240, sfcs: [], action: "" },
        { order: "2102834", operation: "0020", description: "EM6 Testing",    scheduledWorkCenter: "TST-01", actualWorkCenter: "TST-01", scheduledResource: "", actualResource: "", activityId: "ACT-002", quantity: 50,  sfcCompleted: 38,  sfcInWork: 5,  status: "ACTIVE",   scheduledStartDate: "2026-05-05T11:00:00Z", actualStartDate: "2026-05-05T11:30:00Z", scheduledEndDate: "2026-05-05T15:00:00Z", actualEndDate: null,                    scheduledDuration: 240, sfcs: [], action: "Complete" },
        { order: "2102834", operation: "0030", description: "EM6 Packaging",  scheduledWorkCenter: "PKG-01", actualWorkCenter: "",       scheduledResource: "", actualResource: "",          activityId: "ACT-003", quantity: 50,  sfcCompleted: 0,   sfcInWork: 0,  status: "IN_QUEUE", scheduledStartDate: "2026-05-05T15:00:00Z", actualStartDate: null,                   scheduledEndDate: "2026-05-05T17:00:00Z", actualEndDate: null,                    scheduledDuration: 120, sfcs: [], action: "" },
        { order: "2102901", operation: "0010", description: "PCB Soldering",  scheduledWorkCenter: "SMT-02", actualWorkCenter: "SMT-02", scheduledResource: "", actualResource: "", activityId: "ACT-004", quantity: 200, sfcCompleted: 200, sfcInWork: 0,  status: "DONE",     scheduledStartDate: "2026-05-06T06:00:00Z", actualStartDate: "2026-05-06T06:00:00Z", scheduledEndDate: "2026-05-06T10:00:00Z", actualEndDate: "2026-05-06T10:45:00Z", scheduledDuration: 240, sfcs: [], action: "" },
        { order: "2102901", operation: "0020", description: "PCB Inspection", scheduledWorkCenter: "QA-01",  actualWorkCenter: "QA-01",  scheduledResource: "", actualResource: "", activityId: "ACT-005", quantity: 200, sfcCompleted: 185, sfcInWork: 10, status: "DELAYED",  scheduledStartDate: "2026-05-06T10:00:00Z", actualStartDate: "2026-05-06T11:00:00Z", scheduledEndDate: "2026-05-06T14:00:00Z", actualEndDate: null,                    scheduledDuration: 240, sfcs: [], action: "Expedite" },
        { order: "2102901", operation: "0030", description: "PCB Burn-In",    scheduledWorkCenter: "TST-02", actualWorkCenter: "",       scheduledResource: "", actualResource: "",          activityId: "ACT-006", quantity: 200, sfcCompleted: 0,   sfcInWork: 0,  status: "IN_QUEUE", scheduledStartDate: "2026-05-06T14:00:00Z", actualStartDate: null,                   scheduledEndDate: "2026-05-06T18:00:00Z", actualEndDate: null,                    scheduledDuration: 240, sfcs: [], action: "" },
        { order: "2103010", operation: "0010", description: "Housing Mold",   scheduledWorkCenter: "MLD-01", actualWorkCenter: "MLD-01", scheduledResource: "", actualResource: "", activityId: "ACT-007", quantity: 500, sfcCompleted: 500, sfcInWork: 0,  status: "DONE",     scheduledStartDate: "2026-05-07T05:00:00Z", actualStartDate: "2026-05-07T05:00:00Z", scheduledEndDate: "2026-05-07T09:00:00Z", actualEndDate: "2026-05-07T08:50:00Z", scheduledDuration: 240, sfcs: [], action: "" },
        { order: "2103010", operation: "0020", description: "Housing Trim",   scheduledWorkCenter: "ASY-02", actualWorkCenter: "ASY-02", scheduledResource: "", actualResource: "", activityId: "ACT-008", quantity: 500, sfcCompleted: 420, sfcInWork: 20, status: "ACTIVE",   scheduledStartDate: "2026-05-07T09:00:00Z", actualStartDate: "2026-05-07T09:05:00Z", scheduledEndDate: "2026-05-07T13:00:00Z", actualEndDate: null,                    scheduledDuration: 240, sfcs: [], action: "Complete" },
        { order: "2103088", operation: "0010", description: "Cable Harness",  scheduledWorkCenter: "ASY-01", actualWorkCenter: "ASY-01", scheduledResource: "", actualResource: "", activityId: "ACT-009", quantity: 30,  sfcCompleted: 0,   sfcInWork: 0,  status: "DELAYED",  scheduledStartDate: "2026-05-08T07:00:00Z", actualStartDate: "2026-05-08T09:30:00Z", scheduledEndDate: "2026-05-08T09:00:00Z", actualEndDate: null,                    scheduledDuration: 120, sfcs: [], action: "Expedite" },
        { order: "2103088", operation: "0020", description: "Final QA Check", scheduledWorkCenter: "QA-01",  actualWorkCenter: "",       scheduledResource: "", actualResource: "",          activityId: "ACT-010", quantity: 30,  sfcCompleted: 0,   sfcInWork: 0,  status: "IN_QUEUE", scheduledStartDate: "2026-05-08T09:00:00Z", actualStartDate: null,                   scheduledEndDate: "2026-05-08T11:00:00Z", actualEndDate: null,                    scheduledDuration: 120, sfcs: [], action: "" }
    ];

    function MonitoringService(oController) {
        this._oController = oController;
    }

    function _toIso(s) {
        if (!s) { return null; }
        return s.replace(/\//g, "-").replace(" ", "T");
    }

    function _mapStatus(o) {
        if (o.status === "STARTED") {
            const schEnd = o.scheduledEndDate
                ? new Date(o.scheduledEndDate.replace(/\//g, "-").replace(" ", "T")) : null;
            if (schEnd && schEnd < new Date()) { return "DELAYED"; }
            return "ACTIVE";
        }
        if (o.status === "COMPLETE" || o.status === "COMPLETED") { return "DONE"; }
        if (!o.status) { return "IN_QUEUE"; }
        return o.status;
    }

    function _mapRecord(o) {
        return {
            order:               o.shopOrder                               || "",
            operation:           o.stepId                                  || "",
            description:         o.material                                || "",
            scheduledWorkCenter: o.scheduledWorkceter || o.actualWorkcenter || "",
            actualWorkCenter:    o.actualWorkcenter                        || "",
            scheduledResource:   o.scheduledResource                       || "",
            actualResource:      o.actualResource                          || "",
            activityId:          o.id                                      || "",
            quantity:            parseFloat(o.plannedQuantity)             || 0,
            sfcCompleted:        parseFloat(o.confirmedQty)                || 0,
            sfcInWork:           0,
            status:              _mapStatus(o),
            scheduledStartDate:  _toIso(o.scheduledStartDate),
            actualStartDate:     _toIso(o.actualStartDate),
            scheduledEndDate:    _toIso(o.scheduledEndDate),
            actualEndDate:       _toIso(o.actualEndDate),
            scheduledDuration:   parseFloat(o.plannedDuration)             || 0,
            sfcs:                [],
            action:              ""
        };
    }

    // ─── Enrichment layer 1: order/v1/orders → description + SFC list ────────

    MonitoringService.prototype._enrichWithOrderData = function (aMapped, sPlant) {
        const mOrders = {};
        aMapped.forEach(o => { if (o.order) { mOrders[o.order] = true; } });
        const aOrders = Object.keys(mOrders);
        if (aOrders.length === 0) { return Promise.resolve(aMapped); }

        const sBase = this._oController.getPublicApiRestDataSourceUri();
        const oCtrl = this._oController;

        const aFetches = aOrders.map(sOrder =>
            new Promise(resolve => {
                oCtrl.ajaxGetRequest(
                    sBase + "order/v1/orders",
                    { plant: sPlant, order: sOrder },
                    oData => resolve({ order: sOrder, data: oData }),
                    ()    => resolve({ order: sOrder, data: null })
                );
            })
        );

        return Promise.all(aFetches).then(aResults => {
            const mEnrich = {};
            aResults.forEach(r => {
                if (!r.data) { return; }
                mEnrich[r.order] = {
                    description: (r.data.material && r.data.material.description) || "",
                    material:    (r.data.material && r.data.material.material)    || "",
                    sfcs:        Array.isArray(r.data.sfcs) ? r.data.sfcs : []
                };
            });

            return aMapped.map(o => {
                const e = mEnrich[o.order];
                if (!e) { return o; }
                return Object.assign({}, o, {
                    description: e.description || o.description,
                    material:    e.material,
                    sfcs:        e.sfcs
                });
            });
        });
    };

    // ─── Enrichment layer 2: sfc/v1/sfcdetail → per-step description, WC, qty ─

    MonitoringService.prototype._enrichWithSfcDetail = function (aMapped, sPlant) {
        const mSfcs = {};
        aMapped.forEach(o => { (o.sfcs || []).forEach(s => { mSfcs[s] = true; }); });
        const aSfcs = Object.keys(mSfcs);
        if (aSfcs.length === 0) { return Promise.resolve(aMapped); }

        const sBase = this._oController.getPublicApiRestDataSourceUri();
        const oCtrl = this._oController;

        const aFetches = aSfcs.map(sSfc =>
            new Promise(resolve => {
                oCtrl.ajaxGetRequest(
                    sBase + "sfc/v1/sfcdetail",
                    { plant: sPlant, sfc: sSfc },
                    oData => resolve({ sfc: sSfc, data: oData }),
                    ()    => resolve({ sfc: sSfc, data: null })
                );
            })
        );

        return Promise.all(aFetches).then(aResults => {
            // Build step lookup keyed by "shopOrder_stepId", aggregating across SFCs
            const mSteps = {};

            aResults.forEach(r => {
                if (!r.data || !Array.isArray(r.data.steps)) { return; }
                r.data.steps.forEach(step => {
                    const opRef    = (step.operation && step.operation.operation) || "";
                    const shopOrder = opRef.split("-")[0];
                    const key       = shopOrder + "_" + step.stepId;

                    if (!mSteps[key]) {
                        mSteps[key] = {
                            description:      step.description       || "",
                            plannedWorkCenter: step.plannedWorkCenter || "",
                            quantityDone:     0,
                            quantityInWork:   0,
                            quantityInQueue:  0
                        };
                    }
                    mSteps[key].quantityDone    += (step.quantityDone    || 0);
                    mSteps[key].quantityInWork  += (step.quantityInWork  || 0);
                    mSteps[key].quantityInQueue += (step.quantityInQueue || 0);
                });
            });

            return aMapped.map(o => {
                const s = mSteps[o.order + "_" + o.operation];
                if (!s) { return o; }
                return Object.assign({}, o, {
                    description:         s.description       || o.description,
                    scheduledWorkCenter: s.plannedWorkCenter  || o.scheduledWorkCenter,
                    sfcCompleted:        s.quantityDone,
                    sfcInWork:           s.quantityInWork
                });
            });
        });
    };

    // ─── Main entry point ─────────────────────────────────────────────────────

    MonitoringService.prototype.getSchedulesSFCTracking = function (oParams) {
        const sBaseUrl = this._oController.getOwnerComponent().getManifestEntry("/sap.app/dataSources/reoApi/uri");
        const sUrl     = sBaseUrl + "dme/REO/v1/getSchedulesSFCTracking";
        const sPlant   = oParams.plant || "";
        const oService = this;

        return new Promise((resolve) => {
            this._oController.ajaxGetRequest(sUrl, oParams, function (oData) {
                const aRaw = Array.isArray(oData) ? oData
                    : (oData && oData.value) ? oData.value
                    : (oData && oData.data)  ? oData.data
                    : [];
                if (aRaw.length > 0) {
                    const aMapped = aRaw.map(_mapRecord);
                    oService._enrichWithOrderData(aMapped, sPlant)
                        .then(aEnriched => oService._enrichWithSfcDetail(aEnriched, sPlant))
                        .then(resolve);
                } else {
                    resolve(MOCK_DATA);
                }
            }, function (oError) {
                console.warn("[MonitoringService] API error, using mock data", oError);
                resolve(MOCK_DATA);
            });
        });
    };

    // ─── Material list ────────────────────────────────────────────────────────
    // Uses native fetch() — identical to MaterialJsonBuilder_v2 which works.
    // ajaxGetRequest routes to /api/... and returns 404; fetch() uses the
    // correct resolved URL from getPublicApiRestDataSourceUri().

    MonitoringService.prototype.getMaterials = function (sPlant) {
        const sBase = this._oController.getPublicApiRestDataSourceUri();
        const sUrl  = sBase + "material/v2/materials?plant=" +
                      encodeURIComponent(sPlant) + "&size=1000";

        return fetch(sUrl, { headers: { "Accept": "application/json" } })
            .then(function (oResp) { return oResp.json(); })
            .then(function (oData) {
                if (Array.isArray(oData))         { return oData; }
                if (Array.isArray(oData.content)) { return oData.content; }
                return [];
            })
            .catch(function () { return []; });
    };

    // ─── Production Log: OData SfcReporting ──────────────────────────────────

    MonitoringService.prototype.getProductionLog = function (sSfc, sPlant) {
        const sBase = "/comsapdmdmcreportingsfcreport/api/v1/sfcReporting/";
        const oCtrl = this._oController;

        return new Promise(function (resolve, reject) {
            // Step 1: resolve SFC + plant → internal UUID
            oCtrl.ajaxGetRequest(
                sBase + "SfcDetails",
                { "$search": sSfc, "$filter": "Plant eq '" + sPlant + "'", "$top": "1" },
                function (oData) {
                    const aVal = (oData && oData.value) ? oData.value : [];
                    if (!aVal.length) { return resolve({ sfcInfo: {}, log: [] }); }

                    const oRow = aVal[0];
                    const oSfcInfo = {
                        order:           oRow.Order           || "",
                        material:        oRow.Material        || "",
                        materialVersion: oRow.MaterialVersion || "",
                        firstStartedAt:  oRow.FirstStartedAt  || "",
                        lastCompletedAt: oRow.LastCompletedAt || ""
                    };

                    // Step 2: fetch paginated production log events
                    oCtrl.ajaxGetRequest(
                        sBase + "SfcDetails('" + oRow.Id + "')/production_log",
                        {
                            "$orderby": "EventOccuredAtLocal",
                            "$top":     "200",
                            "$select":  "Id,EventType,EventTypeOrderIndex,EventOccuredAtLocal,OperationActivity,RoutingStep,Quantity,BaseUnitOfMeasure,WorkCenter,Resource,User"
                        },
                        function (oLogData) {
                            const aAll = (oLogData && oLogData.value) ? oLogData.value : [];
                            resolve({
                                sfcInfo: oSfcInfo,
                                log: aAll.filter(function (e) {
                                    return e.EventType !== "SFC_YIELD";
                                })
                            });
                        },
                        function () { reject(new Error("Failed to fetch production log events")); }
                    );
                },
                function () { reject(new Error("Failed to resolve SFC to UUID")); }
            );
        });
    };

    return MonitoringService;
});
