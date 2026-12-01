import AppKit
import SkyEyeCore
import SwiftUI

enum WorkspacePage: String, CaseIterable, Identifiable {
    case canvas
    case ports
    case monitoring

    var id: String { rawValue }

    var title: String {
        switch self {
        case .canvas: "SkyEye — Dependencies"
        case .ports: "SkyEye — Ports"
        case .monitoring: "SkyEye — Monitoring"
        }
    }

    var symbol: String {
        switch self {
        case .canvas: "point.3.connected.trianglepath.dotted"
        case .ports: "shield.lefthalf.filled"
        case .monitoring: "waveform.path.ecg"
        }
    }

    var label: String {
        switch self {
        case .canvas: "Dependencies"
        case .ports: "Ports"
        case .monitoring: "Monitoring"
        }
    }
}

@MainActor
final class WorkspaceRouter: ObservableObject {
    @Published var page: WorkspacePage = .canvas
}

/// Single unified SkyEye window hosting Dependencies, Ports, and Monitoring.
@MainActor
final class MainWindowController: NSObject, NSWindowDelegate {
    static let shared = MainWindowController()
    private var window: NSWindow?
    private let router = WorkspaceRouter()
    private let activity = ActivityMonitor()
    private weak var manager: ServiceManager?
    private weak var monitor: NetworkMonitor?

    func show(page: WorkspacePage? = nil, manager: ServiceManager, monitor: NetworkMonitor) {
        self.manager = manager
        self.monitor = monitor
        if window == nil {
            let window = NSWindow(
                contentRect: NSRect(x: 0, y: 0, width: 1200, height: 800),
                styleMask: [.titled, .closable, .miniaturizable, .resizable],
                backing: .buffered, defer: false
            )
            window.isReleasedWhenClosed = false
            window.contentMinSize = NSSize(width: 900, height: 580)
            window.contentView = NSHostingView(
                rootView: MainWorkspaceView(
                    router: router,
                    activity: activity,
                    onSelectPage: { [weak self] next in self?.select(next) }
                )
                .environmentObject(manager)
                .environmentObject(monitor)
                .defaultAppStorage(Preferences.store)
            )
            window.delegate = self
            window.center()
            if !Preferences.isCustomHome {
                window.setFrameUsingName("SkyEyeMainWindow")
                window.setFrameAutosaveName("SkyEyeMainWindow")
            }
            self.window = window
            monitor.alertsVisible = { [weak self] in
                self?.window?.isVisible == true && self?.router.page == .monitoring
            }
        }
        select(page ?? router.page)
        NSApp.activate(ignoringOtherApps: true)
        window?.makeKeyAndOrderFront(nil)
    }

    func select(_ page: WorkspacePage) {
        router.page = page
        window?.title = page.title
        guard let manager, let monitor else { return }
        switch page {
        case .canvas:
            activity.stop()
            monitor.stopPolling()
        case .ports:
            activity.stop()
            monitor.startPolling()
        case .monitoring:
            monitor.markOpened()
            monitor.markAlertsSeen()
            monitor.startPolling()
            activity.start(manager: manager)
        }
    }

    func windowWillClose(_ notification: Notification) {
        activity.stop()
        monitor?.stopPolling()
    }
}

/// Single menu-bar entry point into the unified SkyEye workspace.
struct WorkspaceButton: View {
    @EnvironmentObject private var manager: ServiceManager
    @EnvironmentObject private var monitor: NetworkMonitor

    var body: some View {
        let alerts = monitor.unseenAlerts
        let attention = monitor.attentionCount
        let hasBadge = alerts > 0 || attention > 0
        Button {
            let target: WorkspacePage? = alerts > 0 ? .monitoring : (attention > 0 ? .ports : nil)
            MainWindowController.shared.show(page: target, manager: manager, monitor: monitor)
        } label: {
            Label {
                Text("Workspace")
            } icon: {
                Image(systemName: "macwindow")
                    .overlay(alignment: .topTrailing) {
                        if hasBadge {
                            Circle().fill(Tone.bad).frame(width: 5, height: 5).offset(x: 3, y: -2)
                        }
                    }
            }
        }
        .help(helpText(alerts: alerts, attention: attention))
        .accessibilityLabel(helpText(alerts: alerts, attention: attention))
    }

    private func helpText(alerts: Int, attention: Int) -> String {
        if alerts > 0 { return "Workspace — \(alerts) new alerts" }
        if attention > 0 { return "Workspace — \(attention) ports need review" }
        return "Workspace — Dependencies, Ports, and Monitoring"
    }
}

private struct MainWorkspaceView: View {
    @ObservedObject var router: WorkspaceRouter
    @ObservedObject var activity: ActivityMonitor
    @EnvironmentObject private var manager: ServiceManager
    @EnvironmentObject private var monitor: NetworkMonitor
    let onSelectPage: (WorkspacePage) -> Void

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Spacer()
                HStack(spacing: 4) {
                    ForEach(WorkspacePage.allCases) { item in
                        let selected = router.page == item
                        let badgeCount = item == .ports ? monitor.attentionCount : (item == .monitoring ? monitor.unseenAlerts : 0)
                        Button {
                            onSelectPage(item)
                        } label: {
                            Image(systemName: item.symbol)
                                .font(.system(size: 13, weight: selected ? .semibold : .regular))
                                .foregroundStyle(selected ? Color.primary : Color.secondary)
                                .frame(width: 40, height: 26)
                                .background(
                                    Capsule().fill(selected ? Color.white : Color.clear)
                                        .shadow(color: selected ? Color.black.opacity(0.08) : .clear, radius: 2, y: 1)
                                )
                                .overlay(alignment: .topTrailing) {
                                    if badgeCount > 0 {
                                        Circle().fill(Tone.bad).frame(width: 5, height: 5).offset(x: -7, y: 5)
                                    }
                                }
                        }
                        .buttonStyle(.plain)
                        .help(item.label)
                        .accessibilityLabel(item.label)
                    }
                }
                .padding(3)
                .background(Capsule().fill(Color.primary.opacity(0.06)))
                Spacer()
            }
            .padding(.vertical, 8)
            .background(Color.white)
            Divider()

            Group {
                switch router.page {
                case .canvas:
                    DependencyWorkspace()
                case .ports:
                    PortsWorkspace()
                case .monitoring:
                    MonitoringWorkspace(activity: activity, monitor: monitor)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .background(Color.white)
    }
}
