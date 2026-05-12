import logging

from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.exceptions import InvalidToken, TokenError

auth_logger = logging.getLogger('evcharging.auth')


class LoggingJWTAuthentication(JWTAuthentication):
    def get_validated_token(self, raw_token):
        try:
            return super().get_validated_token(raw_token)
        except (InvalidToken, TokenError) as exc:
            auth_logger.warning('JWT validation failed: %s', str(exc))
            raise
