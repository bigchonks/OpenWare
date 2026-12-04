from openware_shared.scoring import QualitySettings


def quality_factor(parts: dict[str, float], settings: QualitySettings) -> float:
    """Quality from `settings.min` to 1: the minimum plus the weighted mean of the components,
    each from 0 to 1."""
    total = sum(settings.weights.values())
    weighted = (
        sum(parts[key] * weight for key, weight in settings.weights.items()) / total
        if total
        else 1.0
    )
    return round(settings.min + (1 - settings.min) * weighted, 4)
