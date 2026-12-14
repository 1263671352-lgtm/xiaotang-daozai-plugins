function refresh({ settings }) {
    const desktop = settings["desktop-snow"] === "true";
    const island = settings["island-snow"] === "true";
    return {
        status: {
            state: desktop || island ? "running" : "idle",
            label: desktop || island ? "圣诞特效" : "圣诞特效已关闭",
            metrics: [
                { label: "桌面落雪", value: desktop ? "开启" : "关闭" },
                { label: "岛仔积雪", value: island ? "开启" : "关闭" }
            ],
            ...(desktop ? { note: "在岛仔的圣诞桌面设置页调整天气、装饰和互动。" } : {})
        }
    };
}
