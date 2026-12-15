import 'package:material_ui/material_ui.dart' hide Text;

import 'motion.dart';

/// 统一入场动效：淡入 + 轻微上移，可选 0.98 → 1 的微缩放。
///
/// 这不是「给每个控件加一点动画」的糖。整套界面没有涟漪、没有投影抬升，
/// 一块内容突然出现时，用户很难分清是「新内容」还是「原内容被重绘」。
/// [OndraMotion.expo] 的起始段极陡，第一帧就能看见变化，尾段慢下来，
/// 所以读起来是「它进来了」，不是「等它播完」。
///
/// 系统开启减少动态效果时 [OndraMotion.durationOf] 返回零，这里直接返回
/// [child]，不留一个挂载着的 TweenAnimationBuilder。需要重播时给不同的
/// [ValueKey]，例如聊天气泡按消息 id 做 key。
/// 全站默认路由转场：短淡入，不缩放、不平移。
///
/// `showFloatingWindow` 与历史页另有自己的 `PageRouteBuilder`；其余走
/// `Navigator.push` 的地方由主题的 `pageTransitionsTheme` 落到这里。
/// 统一收口的意义是：减少动态效果开启时，所有路由都直接换页，不会出现
/// 「大部分页面不动画，某一页还在滑」的漏网。
class OndraPageTransitionsBuilder extends PageTransitionsBuilder {
  const OndraPageTransitionsBuilder();

  @override
  Widget buildTransitions<T>(
    PageRoute<T> route,
    BuildContext context,
    Animation<double> animation,
    Animation<double> secondaryAnimation,
    Widget child,
  ) {
    final d = OndraMotion.durationOf(context, OndraMotion.hover);
    if (d == Duration.zero) return child;
    return FadeTransition(
      opacity: CurvedAnimation(
        parent: animation,
        curve: OndraMotion.curveOf(context, OndraMotion.expo),
      ),
      child: child,
    );
  }
}

class OndraEntrance extends StatelessWidget {
  const OndraEntrance({
    super.key,
    required this.child,
    this.duration = OndraMotion.panel,
    this.curve = OndraMotion.decel,
    this.rise = 8,
    this.scale = false,
  });

  final Widget child;
  final Duration duration;
  final Curve curve;

  /// 起始位置比终点低多少像素。面板用 8，气泡用 4 更贴身。
  final double rise;

  /// 是否附带 0.98 → 1 的缩放；大块面板不要开，否则边缘会抖。
  final bool scale;

  @override
  Widget build(BuildContext context) {
    final d = OndraMotion.durationOf(context, duration);
    if (d == Duration.zero) return child;
    final c = OndraMotion.curveOf(context, curve);
    return TweenAnimationBuilder<double>(
      tween: Tween<double>(begin: 0, end: 1),
      duration: d,
      curve: c,
      child: child,
      builder: (context, t, child) => Opacity(
        opacity: t,
        child: Transform.translate(
          offset: Offset(0, rise * (1 - t)),
          child: scale
              ? Transform.scale(
                  scale: OndraMotion.pressedScale + (1 - OndraMotion.pressedScale) * t,
                  child: child,
                )
              : child,
        ),
      ),
    );
  }
}
