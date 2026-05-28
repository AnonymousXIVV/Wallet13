import React, { useMemo } from 'react';
import { COUNTRIES, countryByCode, flagUrl } from '../../shared/countries';

/**
 * Phone input: flag + dial prefix (compact), full country names only in the picker list.
 */
const PhoneField = ({
  value = '',
  onChange,
  countryCode = 'US',
  onCountryChange,
  id,
  placeholder = 'Phone number',
  className = '',
}) => {
  const country = useMemo(
    () => countryByCode(countryCode) || COUNTRIES.find((c) => c.code === 'US'),
    [countryCode]
  );

  return (
    <div className={`phone-field ${className}`.trim()}>
      <div className="phone-field__prefix" title={country.name}>
        <div className="phone-field__prefix-display" aria-hidden="true">
          <img
            src={flagUrl(country.flag, 40)}
            alt=""
            className="phone-field__flag"
            width={22}
            height={16}
          />
          <span className="phone-field__dial">{country.dial}</span>
          <i className="fas fa-chevron-down phone-field__chevron" />
        </div>
        <select
          className="phone-field__country-select"
          value={countryCode}
          onChange={(e) => onCountryChange?.(e.target.value)}
          aria-label={`Country (${country.name})`}
        >
          {COUNTRIES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <input
        id={id}
        type="tel"
        className="phone-field__input"
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        placeholder={placeholder}
        autoComplete="tel-national"
      />
    </div>
  );
};

export default PhoneField;
