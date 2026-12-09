from manim import Scene, Circle, Create

class ProbeCircle(Scene):
    def construct(self):
        self.play(Create(Circle(radius=1.5)), run_time=1)
