package com.appvkotest.domain

data class CategoryMeta(
    val code: String,
    val title: String,
)

object CategoryCatalog {
    val all: List<CategoryMeta> = listOf(
        CategoryMeta("COGNITIVE", "Kognitif"),
        CategoryMeta("ACCURACY", "Ketelitian"),
        CategoryMeta("PROJECTIVE", "Gambar Proyektif"),
        CategoryMeta("SITUATIONAL", "Situasi"),
    )

    val orderedCodes: List<String> = all.map { it.code }

    fun displayName(code: String): String =
        all.firstOrNull { it.code == code }?.title ?: code
}
