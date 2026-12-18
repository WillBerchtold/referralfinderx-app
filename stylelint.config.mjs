/** Stylelint for the stylesheets in src/styles. Errors that change what a rule does stay on; layout and notation rules the house style disagrees with are off, each with its reason. */
export default {
  extends: ['stylelint-config-standard'],
  rules: {
    // Values a property cannot take, on top of the standard set's unknown properties and duplicate declarations.
    'declaration-property-value-no-unknown': true,

    // Blank lines: the files are dense on purpose, one rule a line where it fits.
    'rule-empty-line-before': null,
    'comment-empty-line-before': null,
    'at-rule-empty-line-before': null,
    'custom-property-empty-line-before': null,
    'declaration-empty-line-before': null,
    // Names: custom properties and classes follow the design system's own scheme (--ds-*, cr-*, mx-*).
    'custom-property-pattern': null,
    'selector-class-pattern': null,
    // Notation: either form is correct CSS; the files use the shorter or older one.
    'media-feature-range-notation': null,
    'alpha-value-notation': null,
    'color-function-notation': null,
    'color-function-alias-notation': null,
    'selector-not-notation': null,
    'selector-pseudo-element-colon-notation': null,
    'selector-attribute-quotes': null,
    'length-zero-no-unit': null,
    'color-hex-length': null,
    'number-max-precision': null,
    'shorthand-property-no-redundant-values': null,
    'declaration-block-no-redundant-longhand-properties': null,
    // `currentColor` is written as the specification spells it.
    'value-keyword-case': ['lower', { ignoreKeywords: ['currentColor'] }],
    // Order: the files are ordered by component, and later states rely on the cascade, not on specificity order.
    'no-descending-specificity': null,
    // A selector may appear twice when each block handles its own concern, with its own comment.
    'no-duplicate-selectors': null,
    // Safari still reads these in their prefixed form.
    'property-no-vendor-prefix': [true, { ignoreProperties: ['-webkit-text-size-adjust', '-webkit-appearance'] }],
    // The visually hidden pattern keeps `clip` for browsers without clip-path.
    'property-no-deprecated': [true, { ignoreProperties: ['clip'] }],
  },
}
