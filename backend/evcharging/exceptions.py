import logging

from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import exception_handler
from rest_framework_simplejwt.exceptions import InvalidToken, TokenError

auth_logger = logging.getLogger('evcharging.auth')


def custom_exception_handler(exc, context):
    response = exception_handler(exc, context)
    if response is not None:
        return response

    request = context.get('request')
    path = request.path if request else 'unknown'
    method = request.method if request else 'unknown'

    if isinstance(exc, (InvalidToken, TokenError)):
        auth_logger.warning(
            'JWT token error on %s %s: %s',
            method,
            path,
            str(exc),
        )
        return Response(
            {
                'detail': 'Token is invalid or expired.',
                'code': 'token_not_valid',
            },
            status=status.HTTP_401_UNAUTHORIZED,
        )

    auth_logger.exception('Unhandled API error on %s %s', method, path, exc_info=exc)
    return Response(
        {'detail': 'Internal server error.'},
        status=status.HTTP_500_INTERNAL_SERVER_ERROR,
    )
