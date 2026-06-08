sap.ui.define([], function () {
    "use strict";

    const WC_COLORS = ["#0070f2","#e9730c","#107e3e","#bb0000","#5b738b","#9e33c0","#c87000","#1b6dd2"];

    const Formatter = {

        // ─── Status ───────────────────────────────────────────────────────────

        statusText: function (sStatus) {
            const mMap = {
                "ACTIVE":   "Active",
                "IN_QUEUE": "In Queue",
                "DONE":     "Done",
                "DELAYED":  "Delayed",
                "NEW":      "New"
            };
            return mMap[sStatus] || sStatus || "—";
        },

        statusState: function (sStatus) {
            const mMap = {
                "ACTIVE":   "Warning",
                "IN_QUEUE": "None",
                "DONE":     "Success",
                "DELAYED":  "Error",
                "NEW":      "Information"
            };
            return mMap[sStatus] || "None";
        },

        progressState: function (sStatus) {
            if (sStatus === "DONE")    { return "Success"; }
            if (sStatus === "DELAYED") { return "Error"; }
            if (sStatus === "ACTIVE")  { return "Warning"; }
            return "None";
        },

        // ─── Selection ────────────────────────────────────────────────────────

        opCardClass: function (sOrder, sOp, sSelectedKey) {
            const sKey = (sOrder || "") + "_" + (sOp || "");
            return "pmOpCardInner" + (sKey === sSelectedKey ? " pmOpCardSelected" : "");
        },

        orderCardClass: function (sOrder, sSelectedKey) {
            return "pmOpCardInner" + ((sOrder || "") === (sSelectedKey || "") ? " pmOpCardSelected" : "");
        },

        // ─── Dates ────────────────────────────────────────────────────────────

        shortDate: function (sIso) {
            if (!sIso) { return "—"; }
            const d = new Date(sIso);
            return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
        },

        dateTime: function (sIso) {
            if (!sIso) { return "—"; }
            const d = new Date(sIso);
            return d.toLocaleDateString("en-US", { month: "short", day: "numeric" })
                + " " + d.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false });
        },

        // ─── Duration ────────────────────────────────────────────────────────

        duration: function (nMin) {
            if (nMin === null || nMin === undefined || nMin === 0) { return "—"; }
            const h = Math.floor(nMin / 60);
            const m = nMin % 60;
            return h ? h + "h " + (m ? m + "m" : "") : m + "m";
        },

        // ─── Progress ─────────────────────────────────────────────────────────

        pct: function (nDone, nTotal) {
            if (!nTotal) { return 0; }
            return Math.round((nDone / nTotal) * 100);
        },

        pctText: function (nDone, nTotal) {
            const p = !nTotal ? 0 : Math.round((nDone / nTotal) * 100);
            return p + "%";
        },

        // ─── Variance ─────────────────────────────────────────────────────────

        varianceText: function (nMin) {
            if (nMin === null || nMin === undefined) { return "Not started"; }
            if (nMin <= 0)  { return Math.abs(nMin) + "m early"; }
            return nMin + "m late";
        },

        varianceState: function (nMin) {
            if (nMin === null || nMin === undefined) { return "None"; }
            if (nMin <= 0)  { return "Success"; }
            if (nMin < 30)  { return "Warning"; }
            return "Error";
        },

        // ─── Work Center Color ────────────────────────────────────────────────

        wcColor: function (sWC) {
            let h = 0;
            const s = sWC || "";
            for (let i = 0; i < s.length; i++) {
                h = (h * 31 + s.charCodeAt(i)) % WC_COLORS.length;
            }
            return WC_COLORS[h];
        },

        // ─── Fallback ────────────────────────────────────────────────────────

        dash: function (sVal) {
            return sVal || "—";
        },

        sfcList: function (aSfcs) {
            if (!Array.isArray(aSfcs) || !aSfcs.length) { return "—"; }
            return aSfcs.join(",  ");
        },

        // ─── Production Log event types ───────────────────────────────────────

        eventTypeText: function (sType) {
            const mMap = {
                "SFC_CREATE":   "SFC Created",
                "SFC_START":    "Started",
                "SFC_COMPLETE": "Step Complete",
                "SFC_DONE":     "SFC Done",
                "GR_CREATE":    "Goods Receipt"
            };
            return mMap[sType] || sType || "—";
        },

        eventTypeState: function (sType) {
            const mMap = {
                "SFC_CREATE":   "None",
                "SFC_START":    "Warning",
                "SFC_COMPLETE": "Success",
                "SFC_DONE":     "Success",
                "GR_CREATE":    "Information"
            };
            return mMap[sType] || "None";
        },

        // ─── Segmented progress bar with time-ratio Start/Finish flags ──────────
        //  params (7):  sStat, nDone, nTotal, sSchStart, sSchEnd, sActStart, sActEnd
        //  • Time-ratio mode: bar = scheduled window; fill = actual start→end (or now)
        //    ▶ Start flag  — right-pointing triangle; green = on-time, red = late
        //    ■ Finish flag — small square, shown only for DONE SFCs
        //    | Now line    — vertical rule, shown only for ACTIVE SFCs
        //  • Fallback to step-count mode when no valid schedule window exists.
        progressBarHtml: function (sStat, nDone, nTotal, sSchStart, sSchEnd, sActStart, sActEnd) {
            nDone  = Math.max(0, parseInt(nDone,  10) || 0);
            nTotal = Math.max(0, parseInt(nTotal, 10) || 0);

            var mColor = {
                "ACTIVE":   "#e9730c",
                "DONE":     "#107e3e",
                "HOLD":     "#bb0000",
                "NEW":      "#8696a6",
                "IN_QUEUE": "#8696a6"
            };
            var sFill = mColor[sStat] || "#8696a6";

            function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

            // ── Time-ratio mode ───────────────────────────────────────────────
            var tSch0 = sSchStart ? Date.parse(sSchStart) : NaN;
            var tSch1 = sSchEnd   ? Date.parse(sSchEnd)   : NaN;
            var tSpan = tSch1 - tSch0;

            if (!isNaN(tSch0) && !isNaN(tSch1) && tSpan > 0) {
                var tNow  = Date.now();
                var tAct0 = sActStart ? Date.parse(sActStart) : NaN;
                var tAct1 = sActEnd   ? Date.parse(sActEnd)   : NaN;

                var hasFill = !isNaN(tAct0);
                var pFillL  = hasFill ? clamp((tAct0 - tSch0) / tSpan * 100, 0, 100) : 0;
                var pFillR  = !isNaN(tAct1)
                              ? clamp((tAct1 - tSch0) / tSpan * 100, 0, 100)
                              : hasFill
                                  ? clamp((tNow  - tSch0) / tSpan * 100, 0, 100)
                                  : 0;
                var fillW  = Math.max(0, pFillR - pFillL);
                var pNow   = clamp((tNow - tSch0) / tSpan * 100, 0, 100);

                // Equal-spaced step tick dividers (visual reference only)
                var sTicks = "";
                for (var i = 1; i < nTotal; i++) {
                    sTicks += "<span class=\"pmSegTick\" style=\"left:" + (i / nTotal * 100).toFixed(2) + "%\"></span>";
                }

                // ▶ Start flag — right-pointing triangle, green (on-time) or red (late)
                var sStartFlag = "";
                if (hasFill) {
                    var sFC = pFillL > 5 ? "#bb0000" : "#107e3e";
                    sStartFlag = "<span class=\"pmSegFlagStart\" style=\"left:" + pFillL.toFixed(2) + "%;border-left-color:" + sFC + "\"></span>";
                }

                // ■ Finish flag — blue square, only when DONE with known end time
                var sFinishFlag = "";
                if (sStat === "DONE" && !isNaN(tAct1)) {
                    sFinishFlag = "<span class=\"pmSegFlagFinish\" style=\"left:" + pFillR.toFixed(2) + "%\"></span>";
                }

                // | Now line — vertical rule, only when ACTIVE
                var sNowLine = "";
                if (sStat === "ACTIVE") {
                    sNowLine = "<span class=\"pmSegNowLine\" style=\"left:" + pNow.toFixed(2) + "%\"></span>";
                }

                var sFillDiv = hasFill
                    ? "<div class=\"pmSegFill\" style=\"left:" + pFillL.toFixed(2) + "%;width:" + fillW.toFixed(2) + "%;background:" + sFill + "\"></div>"
                    : "";

                return "<div class=\"pmSegBar\">" + sFillDiv + sTicks + sStartFlag + sFinishFlag + sNowLine + "</div>";
            }

            // ── Fallback: step-count mode ─────────────────────────────────────
            var nPct   = nTotal > 0 ? Math.min(100, Math.round(nDone / nTotal * 100)) : 0;
            var sTicks2 = "", sFlags2 = "";
            for (var j = 1; j < nTotal; j++) {
                var p2 = (j / nTotal * 100).toFixed(2);
                sTicks2 += "<span class=\"pmSegTick\" style=\"left:" + p2 + "%\"></span>";
                if (j <= nDone) {
                    sFlags2 += "<span class=\"pmSegFlag\" style=\"left:" + p2 + "%;border-top-color:" + sFill + "\"></span>";
                }
            }
            if (nDone > 0 && nDone < nTotal) {
                sFlags2 += "<span class=\"pmSegFlagNow\" style=\"left:" + nPct + "%\"></span>";
            }
            return "<div class=\"pmSegBar\">" +
                "<div class=\"pmSegFill\" style=\"width:" + nPct + "%;background:" + sFill + "\"></div>" +
                sTicks2 + sFlags2 + "</div>";
        }
    };

    return Formatter;
});
