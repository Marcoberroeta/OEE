/** @odoo-module **/
import { registry } from "@web/core/registry";
import { useService } from "@web/core/utils/hooks";
import { Component, onWillStart, useState } from "@odoo/owl";

export class OeeDashboard extends Component {
    setup() {
        this.orm = useService("orm");
        this.state = useState({ machines: [], summary: {} });
        onWillStart(async () => { await this.load(); });
    }
    async load() {
        const machines = await this.orm.searchRead(
            "pulsar.machine", [],
            ["name", "status", "availability", "oee_percentage", "performance", "current_speed"]
        );
        const producing = machines.filter(m => m.status === "producing").length;
        const stopped = machines.filter(m => m.status === "stopped").length;
        const avgOee = machines.length
            ? machines.reduce((s, m) => s + (m.oee_percentage || 0), 0) / machines.length
            : 0;
        this.state.machines = machines;
        this.state.summary = { total: machines.length, producing, stopped, avgOee };
    }
}
OeeDashboard.template = "pulsar_oee.OeeDashboard";
registry.category("actions").add("dashboard", OeeDashboard);
